package handlers

import "testing"

func TestGatewayAmountUsesQuotedPrice(t *testing.T) {
	got, err := gatewayAmount(45000)
	if err != nil || got != 45000 {
		t.Fatalf("got=%d err=%v", got, err)
	}
}

func TestGatewayAmountRoundsLooseChange(t *testing.T) {
	got, err := gatewayAmount(45200)
	if err != nil || got != 45000 {
		t.Fatalf("unrounded quote must round before gateway, got=%d err=%v", got, err)
	}
	got, err = gatewayAmount(45600)
	if err != nil || got != 46000 {
		t.Fatalf("45600 → %d err=%v", got, err)
	}
}

func TestGatewayAmountRejectsBelowMinimum(t *testing.T) {
	// roundToman(1)=1000, so only non-positive amounts stay invalid.
	if _, err := gatewayAmount(0); err == nil {
		t.Fatal("expected error for zero amount")
	}
	if _, err := gatewayAmount(-1); err == nil {
		t.Fatal("expected error for negative amount")
	}
}

func TestVerifyNOKCancelsWithoutGateway(t *testing.T) {
	if decideVerifyBeforeGateway("NOK", "pending") != verifyCancel {
		t.Fatal("NOK must cancel the pending payment")
	}
	if decideVerifyBeforeGateway("Canceled", "pending") != verifyCancel {
		t.Fatal("Canceled must cancel the pending payment")
	}
}

func TestVerifyIdempotentWhenAlreadyPaid(t *testing.T) {
	if decideVerifyBeforeGateway("OK", "paid") != verifyAlreadyPaid {
		t.Fatal("already-paid verify must short-circuit")
	}
	if decideVerifyBeforeGateway("NOK", "paid") != verifyAlreadyPaid {
		t.Fatal("a later NOK must not un-pay a verified order")
	}
}

func TestVerifyOKCallsGateway(t *testing.T) {
	if decideVerifyBeforeGateway("OK", "pending") != verifyCallGateway {
		t.Fatal("pending OK must call ZarinPal verify")
	}
	if decideVerifyBeforeGateway("", "pending") != verifyCallGateway {
		t.Fatal("missing Status still verifies when Authority is present")
	}
}

func TestVerifyGatewayCodes(t *testing.T) {
	if decideVerifyAfterGateway(100) != "success" {
		t.Fatal("code 100 is first-time success")
	}
	if decideVerifyAfterGateway(101) != "success" {
		t.Fatal("code 101 is already-verified success")
	}
	if decideVerifyAfterGateway(51) != "failed" {
		t.Fatal("other codes fail")
	}
}

func TestParsePayIntentTopupWithoutOrder(t *testing.T) {
	got, err := parsePayIntent("", 20000)
	if err != nil || got != payIntentTopup {
		t.Fatalf("top-up intent got=%q err=%v", got, err)
	}
	got, err = parsePayIntent("order-1", 0)
	if err != nil || got != payIntentOrder {
		t.Fatalf("order intent got=%q err=%v", got, err)
	}
	if _, err := parsePayIntent("", 0); err == nil {
		t.Fatal("empty order and amount must fail")
	}
}

func TestCanChoosePayment(t *testing.T) {
	if canChoosePayment("placed", "pending", "sender") {
		t.Fatal("wallet pay is only after a courier accepts")
	}
	if !canChoosePayment("matched", "pending", "sender") {
		t.Fatal("sender may pay with wallet after accept")
	}
	if !canChoosePayment("in_transit", "pending", "sender") {
		t.Fatal("late wallet pay is still allowed")
	}
	if canChoosePayment("matched", "pending", "recipient") {
		t.Fatal("recipient does not pay from the sender wallet")
	}
	if canChoosePayment("matched", "paid", "sender") {
		t.Fatal("already paid must not debit again")
	}
}

func TestNormalizeCreatePaymentMethod(t *testing.T) {
	if got := normalizeCreatePaymentMethod("online"); got == nil || *got != "online" {
		t.Fatal("online must persist at create time")
	}
	if got := normalizeCreatePaymentMethod("cash"); got == nil || *got != "cash" {
		t.Fatal("cash must persist at create time")
	}
	if got := normalizeCreatePaymentMethod("wallet"); got != nil {
		t.Fatal("wallet is not a gateway method")
	}
	if got := normalizeCreatePaymentMethod(""); got != nil {
		t.Fatal("empty method stays unset")
	}
}

func TestRoundTomanDropsLooseChange(t *testing.T) {
	if got := roundToman(45200); got != 45000 {
		t.Fatalf("45200 → %d", got)
	}
	if got := roundToman(45600); got != 46000 {
		t.Fatalf("45600 → %d", got)
	}
	if got := roundToman(1000); got != 1000 {
		t.Fatalf("1000 → %d", got)
	}
	if got := roundToman(1); got != 1000 {
		t.Fatalf("tiny fare must still be 1000, got %d", got)
	}
	if got := roundToman(0); got != 0 {
		t.Fatalf("zero → %d", got)
	}
}

func TestGatewayOnlyAfterCourierAccepts(t *testing.T) {
	online := "online"
	cash := "cash"
	if canRequestGateway("placed", "pending", &online, "sender") {
		t.Fatal("sender must not pay before a courier accepts")
	}
	if !canRequestGateway("matched", "pending", &online, "sender") {
		t.Fatal("sender online pay is allowed after accept")
	}
	if !canRequestGateway("picked_up", "pending", &online, "sender") {
		t.Fatal("late online pay after pickup is still allowed")
	}
	if canRequestGateway("matched", "pending", &online, "recipient") {
		t.Fatal("recipient pays in cash at delivery, not via gateway")
	}
	if canRequestGateway("matched", "pending", &cash, "sender") {
		t.Fatal("cash never opens ZarinPal")
	}
	if !canRequestGateway("matched", "pending", nil, "sender") {
		t.Fatal("sender can open the gateway after accept before choosing a method")
	}
	if canRequestGateway("placed", "pending", nil, "sender") {
		t.Fatal("unset method still cannot pay before accept")
	}
	if canRequestGateway("matched", "paid", &online, "sender") {
		t.Fatal("already paid must not request again")
	}
	if canRequestGateway("cancelled", "pending", &online, "sender") {
		t.Fatal("cancelled orders cannot pay")
	}
}

func TestNormalizePaidBy(t *testing.T) {
	if normalizePaidBy("recipient") != "recipient" {
		t.Fatal("recipient must stick")
	}
	if normalizePaidBy("SENDER") != "sender" {
		t.Fatal("sender is the default")
	}
	if normalizePaidBy("") != "sender" {
		t.Fatal("empty paidBy is sender")
	}
}

func TestCourierLocationAllowsPresenceWithoutOrder(t *testing.T) {
	if !courierLocationValid("", 35.7, 51.4) {
		t.Fatal("couriers can broadcast location with no active trip")
	}
	if courierLocationValid("", 200, 51.4) {
		t.Fatal("invalid lat must fail")
	}
	if !courierLocationValid("order-1", 35.7, 51.4) {
		t.Fatal("order-scoped pings stay valid")
	}
}

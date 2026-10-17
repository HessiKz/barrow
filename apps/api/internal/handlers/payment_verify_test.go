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

func TestUnpaidOnlineVisibleToCouriers(t *testing.T) {
	online := "online"
	if !orderVisibleToCouriers(&online, "pending") {
		t.Fatal("unpaid online orders must be in the courier pool before payment")
	}
	if !orderVisibleToCouriers(&online, "failed") {
		t.Fatal("failed online retries must still be dispatchable")
	}
}

func TestPaidOnlineVisibleToCouriers(t *testing.T) {
	online := "online"
	if !orderVisibleToCouriers(&online, "paid") {
		t.Fatal("paid online orders should stay visible")
	}
}

func TestCashAndUnsetVisibleToCouriers(t *testing.T) {
	cash := "cash"
	if !orderVisibleToCouriers(&cash, "pending") {
		t.Fatal("cash orders should be dispatched immediately")
	}
	if !orderVisibleToCouriers(nil, "pending") {
		t.Fatal("orders without a method should stay visible")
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

func TestPaidUpdateKeepsAuthority(t *testing.T) {
	if paidPaymentRef("A00000000000000000000000000000000001", "778899") != "A00000000000000000000000000000000001" {
		t.Fatal("payment_ref_id must stay the authority so retry verify still finds the row")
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

func TestPayableFareUsesRevisedPrice(t *testing.T) {
	revised := 55000
	if got := payableFare(40000, &revised); got != 55000 {
		t.Fatalf("revised fare %d", got)
	}
	zero := 0
	if got := payableFare(40000, &zero); got != 40000 {
		t.Fatalf("zero final must fall back, got %d", got)
	}
	if got := payableFare(40000, nil); got != 40000 {
		t.Fatalf("nil final %d", got)
	}
}

func TestCanPayOrderWithWallet(t *testing.T) {
	if canPayOrderWithWallet("placed", "pending", "sender") {
		t.Fatal("wallet pay is only after a courier accepts")
	}
	if !canPayOrderWithWallet("matched", "pending", "sender") {
		t.Fatal("sender may pay with wallet after accept")
	}
	if !canPayOrderWithWallet("in_transit", "pending", "sender") {
		t.Fatal("late wallet pay is still allowed")
	}
	if canPayOrderWithWallet("matched", "pending", "recipient") {
		t.Fatal("recipient does not pay from the sender wallet")
	}
	if canPayOrderWithWallet("matched", "paid", "sender") {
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

func TestCourierPaymentLabel(t *testing.T) {
	online := "online"
	cash := "cash"
	if got := courierPaymentLabel(&online, "paid", "sender"); got != "پرداخت شده" {
		t.Fatalf("paid label=%s", got)
	}
	if got := courierPaymentLabel(&online, "pending", "sender"); !containsPersian(got, "آنلاین") {
		t.Fatalf("pending online label=%s", got)
	}
	if got := courierPaymentLabel(&cash, "pending", "recipient"); !containsPersian(got, "گیرنده") {
		t.Fatalf("recipient cash label=%s", got)
	}
	if got := courierPaymentLabel(&cash, "pending", "sender"); !containsPersian(got, "فرستنده") {
		t.Fatalf("sender cash label=%s", got)
	}
	if got := courierPaymentLabel(nil, "pending", "sender"); !containsPersian(got, "قبول") {
		t.Fatalf("unset method label=%s", got)
	}
}

func TestTripPayAfterAcceptFlow(t *testing.T) {
	online := "online"
	if !orderVisibleToCouriers(&online, "pending") {
		t.Fatal("step 1: placed unpaid must reach couriers")
	}
	if canRequestGateway("placed", "pending", &online, "sender") {
		t.Fatal("step 2: pay is blocked until accept")
	}
	if !canRequestGateway("matched", "pending", &online, "sender") {
		t.Fatal("step 3: after accept, sender can pay")
	}
	if canRequestGateway("matched", "paid", &online, "sender") {
		t.Fatal("step 4: paid trip does not reopen the gateway")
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

func containsPersian(s, needle string) bool {
	return len(s) > 0 && (s == needle || (len(needle) > 0 && stringContains(s, needle)))
}

func stringContains(s, needle string) bool {
	return len(needle) == 0 || (len(s) >= len(needle) && (s == needle || len(s) > 0 && containsFold(s, needle)))
}

func containsFold(s, needle string) bool {
	for i := 0; i+len(needle) <= len(s); i++ {
		if s[i:i+len(needle)] == needle {
			return true
		}
	}
	return false
}

package handlers

import "testing"

func TestGatewayAmountUsesQuotedPrice(t *testing.T) {
	got, err := gatewayAmount(45000)
	if err != nil || got != 45000 {
		t.Fatalf("got=%d err=%v", got, err)
	}
}

func TestGatewayAmountRejectsBelowMinimum(t *testing.T) {
	if _, err := gatewayAmount(999); err == nil {
		t.Fatal("expected error for amount below ZarinPal minimum")
	}
	if _, err := gatewayAmount(0); err == nil {
		t.Fatal("expected error for zero amount")
	}
	if _, err := gatewayAmount(-1); err == nil {
		t.Fatal("expected error for negative amount")
	}
}

func TestUnpaidOnlineHiddenFromCouriers(t *testing.T) {
	online := "online"
	if orderVisibleToCouriers(&online, "pending") {
		t.Fatal("unpaid online orders must stay out of the courier pool")
	}
	if orderVisibleToCouriers(&online, "failed") {
		t.Fatal("failed online orders must stay out of the courier pool")
	}
}

func TestPaidOnlineVisibleToCouriers(t *testing.T) {
	online := "online"
	if !orderVisibleToCouriers(&online, "paid") {
		t.Fatal("paid online orders should be dispatched")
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

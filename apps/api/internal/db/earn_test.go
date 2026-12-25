package db

import "testing"

func TestCourierEarnAmountUsesPayoutThenFare(t *testing.T) {
	payout, revised := 85000, 100000
	if got := courierEarnAmount(&payout, &revised, 90000); got != 85000 {
		t.Fatalf("payout wins, got %d", got)
	}
	zero := 0
	if got := courierEarnAmount(&zero, &revised, 90000); got != 100000 {
		t.Fatalf("zero payout falls back to revised fare, got %d", got)
	}
	if got := courierEarnAmount(nil, nil, 90000); got != 90000 {
		t.Fatalf("quoted fare, got %d", got)
	}
	if got := courierEarnAmount(nil, nil, 0); got != 0 {
		t.Fatalf("empty, got %d", got)
	}
}

package handlers

import "testing"

func TestSplitFarePercentAndFlat(t *testing.T) {
	pct := splitFare(100_000, &commissionInput{Type: "percent", Value: 15}, 10)
	if pct.Commission != 15_000 || pct.Payout != 85_000 {
		t.Fatalf("percent: %+v", pct)
	}
	flat := splitFare(100_000, &commissionInput{Type: "flat", Value: 8_000}, 10)
	if flat.Commission != 8_000 || flat.Payout != 92_000 {
		t.Fatalf("flat: %+v", flat)
	}
	fallback := splitFare(50_000, nil, 20)
	if fallback.Commission != 10_000 || fallback.Payout != 40_000 {
		t.Fatalf("fallback: %+v", fallback)
	}
	capped := splitFare(5_000, &commissionInput{Type: "flat", Value: 9_000}, 10)
	if capped.Commission != 5_000 || capped.Payout != 0 {
		t.Fatalf("cap: %+v", capped)
	}
}

func TestCashWalletLosesCommissionOnly(t *testing.T) {
	kind, amount := courierWalletEffect("cash", 10_200, 49_800)
	if kind != "debit" || amount != 10_200 {
		t.Fatalf("cash: %s %d", kind, amount)
	}
	kind, amount = courierWalletEffect("online", 10_200, 49_800)
	if kind != "credit" || amount != 49_800 {
		t.Fatalf("online: %s %d", kind, amount)
	}
	kind, amount = courierWalletEffect("wallet", 10_200, 49_800)
	if kind != "credit" || amount != 49_800 {
		t.Fatalf("wallet: %s %d", kind, amount)
	}
	kind, amount = courierWalletEffect("", 10_200, 49_800)
	if kind != "credit" || amount != 49_800 {
		t.Fatalf("unset: %s %d", kind, amount)
	}
	kind, amount = courierWalletEffect("cash", 0, 60_000)
	if kind != "" || amount != 0 {
		t.Fatalf("zero fee: %s %d", kind, amount)
	}
}

func TestReferralShareOfCommission(t *testing.T) {
	if got := referralShare(15_000, 20); got != 3_000 {
		t.Fatalf("got %d", got)
	}
	if got := referralShare(15_000, 0); got != 0 {
		t.Fatalf("zero pct %d", got)
	}
	if got := referralShare(0, 50); got != 0 {
		t.Fatalf("zero commission %d", got)
	}
}

func TestIranCardAndSheba(t *testing.T) {
	if err := validateIranCard("6037991234567894"); err != nil {
		t.Fatalf("valid card: %v", err)
	}
	if err := validateIranCard("123"); err == nil {
		t.Fatal("short card")
	}
	if err := validateSheba("IR120170000000123456789123"); err != nil {
		t.Fatalf("valid sheba: %v", err)
	}
	if err := validateSheba("IR12"); err == nil {
		t.Fatal("short sheba")
	}
	if err := validateSheba("12017000000012345678912345"); err == nil {
		t.Fatal("missing IR")
	}
}

func TestAdminCannotActOnSelf(t *testing.T) {
	if err := adminUserActionErr("a1", "a1", false); err == nil {
		t.Fatal("self must reject")
	}
	if err := adminUserActionErr("a1", "u2", false); err != nil {
		t.Fatalf("other user: %v", err)
	}
}

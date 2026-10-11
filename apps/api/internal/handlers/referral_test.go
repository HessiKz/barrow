package handlers

import "testing"

func TestNormalizeReferralCode(t *testing.T) {
	if got := normalizeReferralCode("  ab-12cd  "); got != "AB12CD" {
		t.Fatalf("got %q", got)
	}
	if got := normalizeReferralCode("۱۲۳abc"); got != "123ABC" {
		t.Fatalf("persian digits got %q", got)
	}
	if got := normalizeReferralCode("!!"); got != "" {
		t.Fatalf("junk must be empty, got %q", got)
	}
}

func TestParseReferralSettings(t *testing.T) {
	s := parseReferralSettings(map[string]string{
		"referral_enabled":                   "true",
		"referral_customer_referrer_toman":   "25000",
		"referral_customer_invitee_toman":    "8000",
		"referral_courier_referrer_toman":    "40000",
		"referral_courier_invitee_toman":     "12000",
	})
	if !s.Enabled || s.CustomerReferrer != 25000 || s.CustomerInvitee != 8000 || s.CourierReferrer != 40000 || s.CourierInvitee != 12000 {
		t.Fatalf("%+v", s)
	}
	off := parseReferralSettings(map[string]string{"referral_enabled": "false"})
	if off.Enabled {
		t.Fatal("disabled must stay off")
	}
}

func TestReferralBonusesFollowEachRole(t *testing.T) {
	s := ReferralSettings{
		Enabled:           true,
		CustomerReferrer:  20000,
		CustomerInvitee:   10000,
		CourierReferrer:   30000,
		CourierInvitee:    15000,
	}
	ref, inv := referralBonuses(s, "customer", "customer")
	if ref != 20000 || inv != 10000 {
		t.Fatalf("customer→customer %d %d", ref, inv)
	}
	ref, inv = referralBonuses(s, "courier", "customer")
	if ref != 30000 || inv != 10000 {
		t.Fatalf("courier refers sender %d %d", ref, inv)
	}
	ref, inv = referralBonuses(s, "customer", "courier")
	if ref != 20000 || inv != 15000 {
		t.Fatalf("sender refers courier %d %d", ref, inv)
	}
}

func TestReferralApplyRules(t *testing.T) {
	if err := referralApplyErr(false, "a", "b", ""); err == nil {
		t.Fatal("disabled must reject")
	}
	if err := referralApplyErr(true, "a", "a", ""); err == nil {
		t.Fatal("self-referral must reject")
	}
	if err := referralApplyErr(true, "a", "b", "already"); err == nil {
		t.Fatal("second code must reject")
	}
	if err := referralApplyErr(true, "a", "b", ""); err != nil {
		t.Fatalf("valid apply: %v", err)
	}
}

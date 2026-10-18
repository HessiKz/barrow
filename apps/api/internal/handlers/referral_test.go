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
		"referral_enabled":               "true",
		"referral_customer_referrer_pct": "25",
		"referral_courier_referrer_pct":  "40",
	})
	if !s.Enabled || s.CustomerReferrerPct != 25 || s.CourierReferrerPct != 40 {
		t.Fatalf("%+v", s)
	}
	off := parseReferralSettings(map[string]string{"referral_enabled": "false"})
	if off.Enabled {
		t.Fatal("disabled must stay off")
	}
}

func TestReferralPctFollowsReferrerRole(t *testing.T) {
	s := ReferralSettings{Enabled: true, CustomerReferrerPct: 20, CourierReferrerPct: 30}
	if got := referrerPct(s, "customer"); got != 20 {
		t.Fatalf("customer %d", got)
	}
	if got := referrerPct(s, "courier"); got != 30 {
		t.Fatalf("courier %d", got)
	}
}

func TestReferralPhoneStatus(t *testing.T) {
	valid, can := referralPhoneStatus(false, "", "", false)
	if !valid || !can {
		t.Fatal("open phone with no code can still enter one")
	}
	valid, can = referralPhoneStatus(true, "ABCD12", "", true)
	if can || !valid {
		t.Fatal("locked phone must not accept another code")
	}
	valid, can = referralPhoneStatus(false, "ABCD12", "ABCD12", true)
	if valid || can {
		t.Fatal("own code must be rejected")
	}
	valid, can = referralPhoneStatus(false, "ABCD12", "", false)
	if valid || can {
		t.Fatal("unknown code must be rejected")
	}
	valid, can = referralPhoneStatus(false, "ABCD12", "ZZZZ99", true)
	if !valid || !can {
		t.Fatal("new or unreferred phone can lock a real code")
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

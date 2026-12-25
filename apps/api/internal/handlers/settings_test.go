package handlers

import (
	"context"
	"testing"
)

func TestParseSettingDigits(t *testing.T) {
	for raw, want := range map[string]int{"15": 15, "۱۵": 15, " ١٥ ": 15, "۱5": 15, "۰": 0} {
		if n, err := parseSetting(raw); err != nil || n != want {
			t.Errorf("%q: %d %v", raw, n, err)
		}
	}
	for _, bad := range []string{"", "۱۵٪", "۱.۵", "ده", "1 5"} {
		if n, err := parseSetting(bad); err == nil {
			t.Errorf("%q must not be a number, got %d", bad, n)
		}
	}
	s := parseReferralSettings(map[string]string{"referral_customer_referrer_pct": "۱۲", "referral_courier_referrer_pct": "۰"})
	if s.CustomerReferrerPct != 12 || s.CourierReferrerPct != 0 {
		t.Fatalf("%+v", s)
	}
}

func TestAdminSettingsTakePersianDigits(t *testing.T) {
	e := setup(t)
	e.router = adminRouter()
	admin := e.user("admin")
	const key = "default_commission_pct"
	t.Cleanup(func() { e.exec(`UPDATE app_settings SET value='15' WHERE key=$1`, key) })

	if code, _, raw := e.call(admin, "PUT", "/settings", `{"default_commission_pct":" ۱۲ "}`); code != 200 {
		t.Fatal(code, raw)
	}
	if n := e.num(`SELECT count(*) FROM app_settings WHERE key='default_commission_pct' AND value='12'`); n != 1 {
		t.Fatal("must be stored with Latin digits")
	}
	for _, bad := range []string{"۱۰۱", "-۵", "۱.۵", "۱۵٪", ""} {
		if code, _, raw := e.call(admin, "PUT", "/settings", `{"default_commission_pct":"`+bad+`"}`); code != 400 {
			t.Errorf("%q: %d %s", bad, code, raw)
		}
	}
	// A value saved by an older version is read as well.
	e.exec(`UPDATE app_settings SET value='۱۸' WHERE key=$1`, key)
	if n := settingNumber(context.Background(), key, 15); n != 18 {
		t.Fatal(n)
	}
}

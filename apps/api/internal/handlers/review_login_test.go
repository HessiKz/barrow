package handlers

// Iranian mobile carriers put many subscribers behind one address, so the
// per-address limits are wide and the per-phone and total limits are strict.

import (
	"context"
	"fmt"
	"net/http"
	"net/http/httptest"
	"strings"
	"testing"
	"time"

	"github.com/barrow/api/internal/db"
	"github.com/barrow/api/internal/services/otp"
)

func fromCarrier(h http.HandlerFunc, body string) *httptest.ResponseRecorder {
	r := httptest.NewRequest("POST", "/", strings.NewReader(body))
	r.RemoteAddr = "127.0.0.1:1000"
	r.Header.Set("X-Forwarded-For", "5.120.0.9")
	w := httptest.NewRecorder()
	h(w, r)
	return w
}

func otpFor(n int) string {
	return fmt.Sprintf(`{"phone":"0912%07d","purpose":"login"}`, n)
}

func fakeSMS(t *testing.T, smsCap int) *int {
	sent := 0
	oldSend, oldLimit, oldStore := sendOTP, smsSendLimit, otp.DefaultStore
	sendOTP = func(context.Context, string, string) error { sent++; return nil }
	l := newLimiter(smsCap, time.Hour)
	smsSendLimit = func() *limiter { return l }
	otp.DefaultStore = newMemoryOTP()
	t.Cleanup(func() { sendOTP, smsSendLimit, otp.DefaultStore = oldSend, oldLimit, oldStore })
	t.Setenv("BARROW_ENV", "")
	return &sent
}

func TestOTPLimitsSuitSharedAddresses(t *testing.T) {
	sent := fakeSMS(t, 100000)
	otpRequestIPLimit.Reset("5.120.0.9")
	t.Cleanup(func() { otpRequestIPLimit.Reset("5.120.0.9") })
	for i := 0; i < 300; i++ {
		if w := fromCarrier(RequestOTP, otpFor(i)); w.Code != 200 {
			t.Fatalf("request %d: %d %s", i, w.Code, w.Body)
		}
	}
	if w := fromCarrier(RequestOTP, otpFor(300)); w.Code != 429 {
		t.Fatalf("address limit: %d", w.Code)
	}
	if *sent != 300 {
		t.Fatalf("sent %d", *sent)
	}
}

func TestSMSHourlyCap(t *testing.T) {
	sent := fakeSMS(t, 4)
	otpRequestIPLimit.Reset("5.120.0.9")
	t.Cleanup(func() { otpRequestIPLimit.Reset("5.120.0.9") })
	// One phone hammering is stopped by its own limit and costs only what it sent.
	for i := 0; i < 10; i++ {
		fromCarrier(RequestOTP, otpFor(1))
	}
	if *sent != otp.RateLimit {
		t.Fatalf("one phone got %d messages", *sent)
	}
	if w := fromCarrier(RequestOTP, otpFor(2)); w.Code != 200 {
		t.Fatalf("%d %s", w.Code, w.Body)
	}
	w := fromCarrier(RequestOTP, otpFor(3))
	if w.Code != 503 || !strings.Contains(w.Body.String(), `"sms_busy"`) || w.Header().Get("Retry-After") == "" {
		t.Fatalf("over the cap: %d %s", w.Code, w.Body)
	}
	if *sent != 4 {
		t.Fatalf("sent %d", *sent)
	}
}

func TestSMSHourlyCapSetting(t *testing.T) {
	for value, want := range map[string]int{"": defaultSMSPerHour, "50": 50, "0": defaultSMSPerHour, "-3": defaultSMSPerHour, "many": defaultSMSPerHour} {
		t.Setenv("OTP_HOURLY_CAP", value)
		if got := smsPerHour(); got != want {
			t.Errorf("%q: %d, want %d", value, got, want)
		}
	}
}

func TestPasswordLoginRevealsNothing(t *testing.T) {
	e := setup(t)
	e.router = http.HandlerFunc(PasswordLogin)
	withPassword, without, disabled := e.user("customer"), e.user("customer"), e.user("customer")
	hash, err := hashPassword("right-password")
	if err != nil {
		t.Fatal(err)
	}
	for _, p := range []person{withPassword, disabled} {
		if err := db.SetUserPasswordHash(context.Background(), testPool, p.id, hash); err != nil {
			t.Fatal(err)
		}
	}
	e.exec(`UPDATE users SET is_active=false WHERE id=$1`, disabled.id)

	try := func(phone string) (string, time.Duration) {
		best := time.Hour
		var reply string
		for i := 0; i < 3; i++ {
			passwordPhoneLimit.Reset(phone)
			start := time.Now()
			code, _, raw := e.call(person{}, "POST", "/", `{"phone":"`+phone+`","password":"wrong-password"}`)
			best = min(best, time.Since(start))
			reply = fmt.Sprint(code, " ", raw)
		}
		return reply, best
	}
	wrong, base := try(withPassword.phone)
	if !strings.HasPrefix(wrong, "401 ") || !strings.Contains(wrong, "پیامک") {
		t.Fatal(wrong)
	}
	for name, phone := range map[string]string{"unknown": "09399999998", "no password": without.phone, "disabled": disabled.phone} {
		reply, took := try(phone)
		if reply != wrong {
			t.Errorf("%s: %s", name, reply)
		}
		if took < base/2 || took > base*2 {
			t.Errorf("%s took %v, a wrong password %v", name, took, base)
		}
	}
	// Only someone who knows the password is told the account is disabled.
	passwordPhoneLimit.Reset(disabled.phone)
	if code, _, raw := e.call(person{}, "POST", "/", `{"phone":"`+disabled.phone+`","password":"right-password"}`); code != 403 {
		t.Fatalf("%d %s", code, raw)
	}
}

func TestPasswordLimitsSuitSharedAddresses(t *testing.T) {
	passwordIPLimit.Reset("5.120.0.9")
	t.Cleanup(func() { passwordIPLimit.Reset("5.120.0.9") })
	if passwordPhoneLimit.max != 8 {
		t.Fatal("per-phone limit changed")
	}
	for _, c := range []struct {
		l   *limiter
		min int
	}{{passwordIPLimit, 300}, {otpVerifyIPLimit, 600}} {
		if c.l.max < c.min {
			t.Errorf("per-address limit %d is too tight for a shared address", c.l.max)
		}
	}
}

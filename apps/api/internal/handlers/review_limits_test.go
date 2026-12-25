package handlers

import (
	"net/http"
	"net/http/httptest"
	"testing"
)

func TestPublicEndpointsAreLimitedPerClient(t *testing.T) {
	h := LimitByClient(newLimiter(3, 1<<40), func(w http.ResponseWriter, _ *http.Request) { w.WriteHeader(200) })
	get := func(remote, forwarded string) int {
		r := httptest.NewRequest("GET", "/", nil)
		r.RemoteAddr = remote
		if forwarded != "" {
			r.Header.Set("X-Forwarded-For", forwarded)
		}
		rec := httptest.NewRecorder()
		h(rec, r)
		return rec.Code
	}
	for i := 0; i < 3; i++ {
		// A spoofed header from outside loopback is ignored.
		if got := get("203.0.113.9:1", "10.0.0."+string(rune('1'+i))); got != 200 {
			t.Fatal(got)
		}
		if got := get("127.0.0.1:1", "198.51.100.7"); got != 200 {
			t.Fatal(got)
		}
		if got := get("127.0.0.1:1", "2001:db8:1:2::"+string(rune('1'+i))); got != 200 {
			t.Fatal(got)
		}
	}
	for name, got := range map[string]int{
		"direct client":       get("203.0.113.9:1", "10.9.9.9"),
		"behind the proxy":    get("127.0.0.1:1", "1.2.3.4, 198.51.100.7"),
		"one IPv6 subscriber": get("127.0.0.1:1", "2001:db8:1:2::ffff"),
	} {
		if got != 429 {
			t.Errorf("%s: %d", name, got)
		}
	}
	if got := get("127.0.0.1:1", "198.51.100.8"); got != 200 {
		t.Errorf("another client: %d", got)
	}
}

func TestReferralCheckDoesNotRevealRegistration(t *testing.T) {
	e := setup(t)
	e.router = http.HandlerFunc(CheckReferralPhone)
	inviter, member := e.user("customer"), e.user("customer")
	e.exec(`UPDATE users SET referral_code='CODE1234' WHERE id=$1`, inviter.id)
	e.exec(`UPDATE users SET referred_by=$2 WHERE id=$1`, member.id, inviter.id)
	for _, code := range []string{"", "&code=CODE1234", "&code=NOPE9999"} {
		_, _, known := e.call(person{}, "GET", "/?phone="+member.phone+code, "")
		_, _, unknown := e.call(person{}, "GET", "/?phone=09399999999"+code, "")
		_, _, own := e.call(person{}, "GET", "/?phone="+inviter.phone+code, "")
		if known != unknown || own != unknown {
			t.Fatalf("%q: %s vs %s vs %s", code, known, unknown, own)
		}
	}
}

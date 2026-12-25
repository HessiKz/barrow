package handlers

import (
	"encoding/json"
	"net/http"
	"net/http/httptest"
	"testing"

	"github.com/barrow/api/internal/services/storage"
)

func TestZarinpalModeNeverGuesses(t *testing.T) {
	cases := []struct {
		live, sandbox string
		want          zarinpalModeKind
	}{
		{"true", "", zarinpalLive}, {"false", "", zarinpalSandbox}, {"", "1", zarinpalSandbox},
		{"false", "1", zarinpalSandbox}, {"", "", zarinpalOff}, {"true", "1", zarinpalOff}, {"yes", "", zarinpalOff},
	}
	for _, c := range cases {
		t.Setenv("ZARINPAL_LIVE", c.live)
		t.Setenv("ZARINPAL_SANDBOX", c.sandbox)
		if got := zarinpalMode(); got != c.want {
			t.Errorf("live=%q sandbox=%q: %q", c.live, c.sandbox, got)
		}
	}
}

func TestZarinpalRefusesWhenModeUnset(t *testing.T) {
	t.Setenv("ZARINPAL_LIVE", "")
	t.Setenv("ZARINPAL_SANDBOX", "")
	t.Setenv("ZARINPAL_MERCHANT_ID", "m")
	t.Setenv("JWT_SECRET", "s")
	rec := httptest.NewRecorder()
	issueToken(rec, "u", "09120000000", "customer")
	req := httptest.NewRequest(http.MethodPost, "/", nil)
	req.Header.Set("Authorization", "Bearer "+tokenFrom(t, rec))
	out := httptest.NewRecorder()
	ZarinpalRequest(out, req)
	if out.Code != 503 {
		t.Fatalf("code %d %s", out.Code, out.Body)
	}
}

func TestDevOTPCodeNeedsStaging(t *testing.T) {
	t.Setenv("OTP_DEV_CODE", "111111")
	t.Setenv("BARROW_ENV", "")
	if devOTPCode() != "" {
		t.Fatal("dev code active outside staging")
	}
	t.Setenv("BARROW_ENV", "staging")
	if devOTPCode() != "111111" {
		t.Fatal("dev code inactive on staging")
	}
}

func TestUploadDirHasNoDefault(t *testing.T) {
	t.Setenv("UPLOAD_DIR", "")
	t.Setenv("SUPABASE_URL", "")
	if _, err := storage.Upload("avatars", "a/b.jpg", []byte("x")); err == nil {
		t.Fatal("upload without UPLOAD_DIR must fail")
	}
}

func TestClientIPTrustsOnlyLoopbackProxy(t *testing.T) {
	r := httptest.NewRequest(http.MethodGet, "/", nil)
	r.RemoteAddr = "127.0.0.1:1"
	if clientIP(r) != "" {
		t.Fatal("unknown client must be empty")
	}
	r.Header.Set("X-Forwarded-For", "6.6.6.6, 5.5.5.5")
	if got := clientIP(r); got != "5.5.5.5" {
		t.Fatal(got)
	}
	r.RemoteAddr = "9.9.9.9:1"
	if got := clientIP(r); got != "9.9.9.9" {
		t.Fatal(got)
	}
}

func tokenFrom(t *testing.T, rec *httptest.ResponseRecorder) string {
	t.Helper()
	var body struct{ Token string }
	if err := json.Unmarshal(rec.Body.Bytes(), &body); err != nil {
		t.Fatal(err)
	}
	return body.Token
}

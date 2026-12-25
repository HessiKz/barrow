package handlers

import (
	"encoding/json"
	"strings"
	"testing"
)

func TestZarinpalProductionURLs(t *testing.T) {
	t.Setenv("ZARINPAL_LIVE", "true")
	t.Setenv("ZARINPAL_SANDBOX", "")
	t.Setenv("ZARINPAL_API_BASE", "")
	t.Setenv("ZARINPAL_STARTPAY_BASE", "")
	if got := zarinpalRequestURL(); got != "https://api.zarinpal.com/pg/v4/payment/request.json" {
		t.Fatalf("request url=%s", got)
	}
	if got := zarinpalVerifyURL(); got != "https://api.zarinpal.com/pg/v4/payment/verify.json" {
		t.Fatalf("verify url=%s", got)
	}
	if got := zarinpalStartPayURL("A123"); got != "https://www.zarinpal.com/pg/StartPay/A123" {
		t.Fatalf("start pay=%s", got)
	}
}

func TestZarinpalSandboxURLs(t *testing.T) {
	t.Setenv("ZARINPAL_LIVE", "")
	t.Setenv("ZARINPAL_SANDBOX", "1")
	t.Setenv("ZARINPAL_API_BASE", "")
	t.Setenv("ZARINPAL_STARTPAY_BASE", "")
	if !strings.Contains(zarinpalRequestURL(), "sandbox.zarinpal.com") {
		t.Fatalf("sandbox request=%s", zarinpalRequestURL())
	}
	if got := zarinpalStartPayURL("A123"); got != "https://sandbox.zarinpal.com/pg/StartPay/A123" {
		t.Fatalf("sandbox start pay=%s", got)
	}
}

func TestZarinpalCallbackIgnoresClientURL(t *testing.T) {
	t.Setenv("ZARINPAL_CALLBACK_URL", "https://ai-barrow.ir/payment/callback")
	got := zarinpalCallbackURL("https://evil.example/steal")
	if got != "https://ai-barrow.ir/payment/callback" {
		t.Fatalf("callback=%s", got)
	}
}

func TestParseZarinpalRequestSuccess(t *testing.T) {
	raw := []byte(`{"data":{"code":100,"message":"Success","authority":"A00000000000000000000000000000000001","fee":0},"errors":[]}`)
	auth, code, err := parseZarinpalRequestBody(raw)
	if err != nil || code != 100 || auth != "A00000000000000000000000000000000001" {
		t.Fatalf("auth=%s code=%d err=%v", auth, code, err)
	}
}

func TestParseZarinpalVerifyAlreadyVerified(t *testing.T) {
	raw := []byte(`{"data":{"code":101,"message":"Verified","ref_id":778899},"errors":[]}`)
	ref, code, err := parseZarinpalVerifyBody(raw)
	if err != nil || code != 101 || ref != "778899" {
		t.Fatalf("ref=%s code=%d err=%v", ref, code, err)
	}
}

func TestZarinpalRequestPayloadUsesToman(t *testing.T) {
	b := zarinpalRequestPayload("mid", 45000, "https://ai-barrow.ir/payment/callback", "سفارش")
	var payload map[string]any
	if err := json.Unmarshal(b, &payload); err != nil {
		t.Fatal(err)
	}
	if payload["currency"] != "IRT" {
		t.Fatalf("currency=%v", payload["currency"])
	}
	if payload["amount"] != float64(45000) {
		t.Fatalf("amount=%v", payload["amount"])
	}
	if payload["merchant_id"] != "mid" {
		t.Fatalf("merchant=%v", payload["merchant_id"])
	}
}

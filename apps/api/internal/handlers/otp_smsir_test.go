package handlers

import (
	"encoding/json"
	"net/http"
	"net/http/httptest"
	"strings"
	"testing"
)

func TestRequestOTPDevSucceedsWithoutSmsir(t *testing.T) {
	t.Setenv("SMS_IR_API_KEY", "")
	t.Setenv("OTP_DISABLE_RATE", "1")
	t.Setenv("KAVENEGAR_API_KEY", "")
	rec := httptest.NewRecorder()
	req := httptest.NewRequest(http.MethodPost, "/api/otp/request", strings.NewReader(`{"phone":"09120000000","purpose":"login"}`))
	RequestOTP(rec, req)
	if rec.Code != 200 {
		t.Fatalf("code=%d body=%s", rec.Code, rec.Body.String())
	}
}

func TestRequestOTPDevCodeSkipsSmsir(t *testing.T) {
	t.Setenv("OTP_DEV_CODE", "111111")
	t.Setenv("SMS_IR_API_KEY", "test-key")
	t.Setenv("SMS_IR_BASE_URL", "http://127.0.0.1:1")
	t.Setenv("OTP_DISABLE_RATE", "1")

	rec := httptest.NewRecorder()
	req := httptest.NewRequest(http.MethodPost, "/api/otp/request", strings.NewReader(`{"phone":"09121112233","purpose":"login"}`))
	RequestOTP(rec, req)
	if rec.Code != 200 {
		t.Fatalf("code=%d body=%s", rec.Code, rec.Body.String())
	}
}

func TestRequestOTPSmsirFailureReturns502(t *testing.T) {
	srv := httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		w.Header().Set("Content-Type", "application/json")
		_, _ = w.Write([]byte(`{"status":113,"message":"template not found"}`))
	}))
	t.Cleanup(srv.Close)

	t.Setenv("OTP_DEV_CODE", "")
	t.Setenv("SMS_IR_API_KEY", "test-key")
	t.Setenv("SMS_IR_BASE_URL", srv.URL)
	t.Setenv("SMS_IR_TEMPLATE_ID", "123456")
	t.Setenv("OTP_DISABLE_RATE", "1")

	rec := httptest.NewRecorder()
	req := httptest.NewRequest(http.MethodPost, "/api/otp/request", strings.NewReader(`{"phone":"09121112233","purpose":"login"}`))
	RequestOTP(rec, req)
	if rec.Code != http.StatusBadGateway {
		t.Fatalf("code=%d body=%s", rec.Code, rec.Body.String())
	}
	var body map[string]string
	if err := json.Unmarshal(rec.Body.Bytes(), &body); err != nil {
		t.Fatalf("json: %v", err)
	}
	if body["error"] == "" {
		t.Fatal("expected persian error")
	}
}

func TestRequestOTPSandboxKeyReturns502(t *testing.T) {
	t.Setenv("OTP_DEV_CODE", "")
	t.Setenv("SMS_IR_API_KEY", "test-key")
	t.Setenv("SMS_IR_BASE_URL", "https://api.sms.ir/v1")
	t.Setenv("SMS_IR_TEMPLATE_ID", "123456")
	t.Setenv("OTP_DISABLE_RATE", "1")

	rec := httptest.NewRecorder()
	req := httptest.NewRequest(http.MethodPost, "/api/otp/request", strings.NewReader(`{"phone":"09121112233","purpose":"login"}`))
	RequestOTP(rec, req)
	if rec.Code != http.StatusBadGateway {
		t.Fatalf("code=%d body=%s", rec.Code, rec.Body.String())
	}
	if !strings.Contains(rec.Body.String(), "تست") {
		t.Fatalf("expected sandbox message, got %s", rec.Body.String())
	}
}

package handlers

import (
	"encoding/json"
	"net/http"
	"net/http/httptest"
	"strings"
	"testing"

	"github.com/golang-jwt/jwt/v5"
)

func TestRequestOTPInvalidPhoneIsPersian(t *testing.T) {
	rec := httptest.NewRecorder()
	req := httptest.NewRequest(http.MethodPost, "/api/otp/request", strings.NewReader(`{"phone":"123","purpose":"login"}`))
	RequestOTP(rec, req)
	if rec.Code != 400 {
		t.Fatalf("code=%d body=%s", rec.Code, rec.Body.String())
	}
	if !strings.Contains(rec.Body.String(), "موبایل") {
		t.Fatalf("expected persian phone error, got %s", rec.Body.String())
	}
}

func TestRequestOTPDevSucceedsWithoutSmsir(t *testing.T) {
	t.Setenv("SMS_IR_API_KEY", "")
	t.Setenv("BARROW_ENV", "staging")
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
	t.Setenv("BARROW_ENV", "staging")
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
	t.Setenv("BARROW_ENV", "staging")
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

func TestIssueTokenLastsAYear(t *testing.T) {
	t.Setenv("JWT_SECRET", "test-secret-not-for-production")
	rec := httptest.NewRecorder()
	issueToken(rec, "user-id", "09120000000", "customer")
	if rec.Code != 200 {
		t.Fatalf("code=%d body=%s", rec.Code, rec.Body.String())
	}
	var body struct {
		Token string `json:"token"`
	}
	if err := json.Unmarshal(rec.Body.Bytes(), &body); err != nil {
		t.Fatalf("json: %v", err)
	}
	secret, secretErr := jwtSecret()
	if secretErr != nil {
		t.Fatalf("jwtSecret: %v", secretErr)
	}
	tok, err := jwt.Parse(body.Token, func(t *jwt.Token) (interface{}, error) {
		return secret, nil
	})
	if err != nil || tok == nil || !tok.Valid {
		t.Fatalf("parse: %v", err)
	}
	claims, ok := tok.Claims.(jwt.MapClaims)
	if !ok {
		t.Fatal("claims")
	}
	exp, _ := claims["exp"].(float64)
	iat, _ := claims["iat"].(float64)
	days := (exp - iat) / 86400
	if days < 360 || days > 370 {
		t.Fatalf("ttl days=%v want ~365", days)
	}
}

func TestRequestOTPSandboxKeyReturns502(t *testing.T) {
	t.Setenv("OTP_DEV_CODE", "")
	t.Setenv("SMS_IR_API_KEY", "test-key")
	t.Setenv("SMS_IR_BASE_URL", "https://api.sms.ir/v1")
	t.Setenv("SMS_IR_TEMPLATE_ID", "123456")
	t.Setenv("BARROW_ENV", "staging")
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

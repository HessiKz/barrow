package smsir

import (
	"context"
	"encoding/json"
	"errors"
	"fmt"
	"io"
	"net/http"
	"net/http/httptest"
	"strings"
	"testing"
)

func TestPickVerifyTemplatePrefersActiveVerifyWithCODE(t *testing.T) {
	templates := []Template{
		{ID: 100000, Title: "default", Type: 2, Status: 2},
		{ID: 111, Title: "inactive", Type: 1, Status: 1, Params: []string{"CODE"}},
		{ID: 123456, Title: "Sandbox کد تایید #CODE#", Type: 1, Status: 2, Params: []string{"CODE"}},
	}
	id, param, ok := pickVerifyTemplate(templates)
	if !ok {
		t.Fatal("expected a template")
	}
	if id != 123456 {
		t.Fatalf("id=%d want 123456", id)
	}
	if param != "CODE" {
		t.Fatalf("param=%q want CODE", param)
	}
}

func TestPickVerifyTemplateReadsHashPlaceholder(t *testing.T) {
	templates := []Template{
		{ID: 9, Title: "otp #Code#", Type: 1, Status: 2},
	}
	id, param, ok := pickVerifyTemplate(templates)
	if !ok || id != 9 || !strings.EqualFold(param, "CODE") && param != "Code" {
		t.Fatalf("got id=%d param=%q ok=%v", id, param, ok)
	}
}

func TestPickVerifyTemplateEmpty(t *testing.T) {
	if _, _, ok := pickVerifyTemplate(nil); ok {
		t.Fatal("empty list should not pick")
	}
}

func TestSendOTPPostsVerifyTemplate(t *testing.T) {
	var gotPath string
	var gotKey string
	var gotBody map[string]any
	srv := httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		gotPath = r.URL.Path
		gotKey = r.Header.Get("x-api-key")
		raw, _ := io.ReadAll(r.Body)
		_ = json.Unmarshal(raw, &gotBody)
		w.Header().Set("Content-Type", "application/json")
		_, _ = w.Write([]byte(`{"status":1,"data":{"messageId":1,"cost":1}}`))
	}))
	t.Cleanup(srv.Close)

	c := &Client{
		APIKey:     "test-key",
		BaseURL:    srv.URL,
		TemplateID: 123456,
		ParamName:  "CODE",
		HTTP:       srv.Client(),
	}
	if err := c.SendOTP(context.Background(), "09055961896", "654321"); err != nil {
		t.Fatalf("send: %v", err)
	}
	if gotKey != "test-key" {
		t.Fatalf("api key header=%q", gotKey)
	}
	if !strings.Contains(gotPath, "/send/verify") {
		t.Fatalf("path=%q", gotPath)
	}
	if gotBody["mobile"] != "09055961896" {
		t.Fatalf("mobile=%v", gotBody["mobile"])
	}
	if int(gotBody["templateId"].(float64)) != 123456 {
		t.Fatalf("templateId=%v", gotBody["templateId"])
	}
}

func TestSendOTPFailsOnProviderStatus(t *testing.T) {
	srv := httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		w.WriteHeader(200)
		_, _ = w.Write([]byte(`{"status":113,"message":"template not found"}`))
	}))
	t.Cleanup(srv.Close)

	c := &Client{
		APIKey:     "test-key",
		BaseURL:    srv.URL,
		TemplateID: 1,
		ParamName:  "CODE",
		HTTP:       srv.Client(),
	}
	err := c.SendOTP(context.Background(), "09055961896", "111111")
	if err == nil {
		t.Fatal("expected error")
	}
	if strings.Contains(err.Error(), "111111") {
		t.Fatalf("error leaked otp code: %v", err)
	}
}

func TestSendOTPPicksTemplateWhenUnset(t *testing.T) {
	var verifyCalled bool
	srv := httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		w.Header().Set("Content-Type", "application/json")
		if strings.Contains(r.URL.Path, "templates") {
			_, _ = w.Write([]byte(`{"status":1,"data":[{"id":123456,"title":"Sandbox","type":1,"status":2,"params":["CODE"]}]}`))
			return
		}
		if strings.Contains(r.URL.Path, "send/verify") {
			verifyCalled = true
			_, _ = w.Write([]byte(`{"status":1,"data":{"messageId":2}}`))
			return
		}
		http.NotFound(w, r)
	}))
	t.Cleanup(srv.Close)

	c := &Client{APIKey: "k", BaseURL: srv.URL, HTTP: srv.Client()}
	if err := c.SendOTP(context.Background(), "09120000000", "222222"); err != nil {
		t.Fatalf("send: %v", err)
	}
	if !verifyCalled {
		t.Fatal("verify send was not called")
	}
	if c.TemplateID != 123456 {
		t.Fatalf("cached template=%d", c.TemplateID)
	}
}

func TestConfigured(t *testing.T) {
	t.Setenv("SMS_IR_API_KEY", "")
	if Configured() {
		t.Fatal("empty key should be unconfigured")
	}
	t.Setenv("SMS_IR_API_KEY", "abc")
	if !Configured() {
		t.Fatal("non-empty key should be configured")
	}
}

type failTransport struct{ t *testing.T }

func (f failTransport) RoundTrip(*http.Request) (*http.Response, error) {
	f.t.Fatal("sandbox live send must not call sms.ir")
	return nil, nil
}

func TestSendOTPFallsBackToBulkWhenNoTemplate(t *testing.T) {
	var bulk map[string]any
	var bulkPath string
	srv := httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		w.Header().Set("Content-Type", "application/json")
		switch {
		case r.Method == http.MethodGet && strings.Contains(r.URL.Path, "templates"):
			_, _ = w.Write([]byte(`{"status":1,"data":[]}`))
		case r.Method == http.MethodGet && strings.Contains(r.URL.Path, "line"):
			_, _ = w.Write([]byte(`{"status":1,"data":[3000536446,30002108028668]}`))
		case r.Method == http.MethodPost && strings.Contains(r.URL.Path, "send/bulk"):
			bulkPath = r.URL.Path
			raw, _ := io.ReadAll(r.Body)
			_ = json.Unmarshal(raw, &bulk)
			_, _ = w.Write([]byte(`{"status":1,"data":{"packId":"p","cost":1,"messageIds":[99]}}`))
		case r.Method == http.MethodGet && strings.Contains(r.URL.Path, "/send/"):
			_, _ = w.Write([]byte(`{"status":1,"data":{"messageId":99,"deliveryState":1}}`))
		default:
			http.NotFound(w, r)
		}
	}))
	t.Cleanup(srv.Close)

	c := &Client{APIKey: "k", BaseURL: srv.URL, HTTP: srv.Client()}
	if err := c.SendOTP(context.Background(), "09055961896", "654321"); err != nil {
		t.Fatalf("send: %v", err)
	}
	if !strings.Contains(bulkPath, "send/bulk") {
		t.Fatalf("path=%q", bulkPath)
	}
	if bulk["messageText"] == nil || !strings.Contains(fmt.Sprint(bulk["messageText"]), "654321") {
		t.Fatalf("message=%v", bulk["messageText"])
	}
	mobiles, _ := bulk["mobiles"].([]any)
	if len(mobiles) != 1 || mobiles[0] != "09055961896" {
		t.Fatalf("mobiles=%v", bulk["mobiles"])
	}
	if int64(bulk["lineNumber"].(float64)) != 3000536446 {
		t.Fatalf("line=%v", bulk["lineNumber"])
	}
}

func TestSendOTPRejectsLiveSandboxTemplate(t *testing.T) {
	c := &Client{
		APIKey:     "k",
		BaseURL:    defaultBaseURL,
		TemplateID: 123456,
		ParamName:  "CODE",
		HTTP:       &http.Client{Transport: failTransport{t}},
	}
	err := c.SendOTP(context.Background(), "09055961896", "111111")
	if err == nil {
		t.Fatal("expected sandbox error")
	}
	if !strings.Contains(err.Error(), "sandbox") {
		t.Fatalf("err=%v", err)
	}
}

func TestSendOTPFailsWhenDeliveryRejected(t *testing.T) {
	srv := httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		w.Header().Set("Content-Type", "application/json")
		switch {
		case r.Method == http.MethodGet && strings.Contains(r.URL.Path, "templates"):
			_, _ = w.Write([]byte(`{"status":1,"data":[]}`))
		case r.Method == http.MethodGet && strings.Contains(r.URL.Path, "line"):
			_, _ = w.Write([]byte(`{"status":1,"data":[3000536446]}`))
		case r.Method == http.MethodPost && strings.Contains(r.URL.Path, "send/bulk"):
			_, _ = w.Write([]byte(`{"status":1,"data":{"messageIds":[7]}}`))
		case r.Method == http.MethodGet && strings.Contains(r.URL.Path, "/send/"):
			_, _ = w.Write([]byte(`{"status":1,"data":{"messageId":7,"deliveryState":6}}`))
		default:
			http.NotFound(w, r)
		}
	}))
	t.Cleanup(srv.Close)

	c := &Client{APIKey: "k", BaseURL: srv.URL, HTTP: srv.Client()}
	err := c.SendOTP(context.Background(), "09055961896", "654321")
	if err == nil {
		t.Fatal("expected delivery error")
	}
	var de *DeliveryError
	if !errors.As(err, &de) || de.State != 6 {
		t.Fatalf("err=%v", err)
	}
}

func TestPickSendErrorPrefersDeliveryOverInactiveLine(t *testing.T) {
	err := pickSendError([]error{ErrLineInactive, &DeliveryError{State: 6}, ErrLineInactive})
	var de *DeliveryError
	if !errors.As(err, &de) || de.State != 6 {
		t.Fatalf("err=%v", err)
	}
}

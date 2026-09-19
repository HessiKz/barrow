package handlers

import (
	"bytes"
	"context"
	"encoding/json"
	"fmt"
	"log"
	"net/http"
	"os"
	"strings"
	"time"

	"github.com/barrow/api/internal/db"
)

var zarinpalHTTP = &http.Client{Timeout: 20 * time.Second}

func zarinpalMerchant() string {
	return strings.TrimSpace(os.Getenv("ZARINPAL_MERCHANT_ID"))
}

func zarinpalUseSandbox() bool {
	return os.Getenv("ZARINPAL_SANDBOX") == "1"
}

func zarinpalAPIRoot() string {
	if base := strings.TrimRight(os.Getenv("ZARINPAL_API_BASE"), "/"); base != "" {
		return base
	}
	if zarinpalUseSandbox() {
		return "https://sandbox.zarinpal.com/pg/v4/payment"
	}
	return "https://api.zarinpal.com/pg/v4/payment"
}

func zarinpalRequestURL() string {
	return zarinpalAPIRoot() + "/request.json"
}

func zarinpalVerifyURL() string {
	return zarinpalAPIRoot() + "/verify.json"
}

func zarinpalStartPayURL(authority string) string {
	if zarinpalUseSandbox() {
		return "https://sandbox.zarinpal.com/pg/StartPay/" + authority
	}
	return "https://www.zarinpal.com/pg/StartPay/" + authority
}

func zarinpalCallbackURL(_ string) string {
	if u := strings.TrimSpace(os.Getenv("ZARINPAL_CALLBACK_URL")); u != "" {
		return u
	}
	return "https://ai-barrow.ir/payment/callback"
}

func zarinpalRequestPayload(merchantID string, amount int, callback, description string) []byte {
	b, _ := json.Marshal(map[string]any{
		"merchant_id":  merchantID,
		"amount":       amount,
		"callback_url": callback,
		"description":  description,
		"currency":     "IRT",
	})
	return b
}

type zarinpalData struct {
	Code      int             `json:"code"`
	Authority string          `json:"authority"`
	Message   string          `json:"message"`
	RefID     json.RawMessage `json:"ref_id"`
}

type zarinpalEnvelope struct {
	Data zarinpalData `json:"data"`
}

func parseZarinpalRequestBody(raw []byte) (authority string, code int, err error) {
	var env zarinpalEnvelope
	if err = json.Unmarshal(raw, &env); err != nil {
		return "", 0, err
	}
	return env.Data.Authority, env.Data.Code, nil
}

func refIDString(raw json.RawMessage) string {
	if len(raw) == 0 || string(raw) == "null" {
		return ""
	}
	var asString string
	if json.Unmarshal(raw, &asString) == nil && asString != "" {
		return asString
	}
	var asNum json.Number
	if json.Unmarshal(raw, &asNum) == nil {
		return asNum.String()
	}
	return strings.Trim(string(raw), `"`)
}

func parseZarinpalVerifyBody(raw []byte) (refID string, code int, err error) {
	var env zarinpalEnvelope
	if err = json.Unmarshal(raw, &env); err != nil {
		return "", 0, err
	}
	return refIDString(env.Data.RefID), env.Data.Code, nil
}

func postZarinpal(url string, payload []byte) ([]byte, error) {
	req, err := http.NewRequest(http.MethodPost, url, bytes.NewReader(payload))
	if err != nil {
		return nil, err
	}
	req.Header.Set("Content-Type", "application/json")
	req.Header.Set("Accept", "application/json")
	resp, err := zarinpalHTTP.Do(req)
	if err != nil {
		return nil, err
	}
	defer resp.Body.Close()
	var buf bytes.Buffer
	if _, err := buf.ReadFrom(resp.Body); err != nil {
		return nil, err
	}
	return buf.Bytes(), nil
}

func ZarinpalRequest(w http.ResponseWriter, r *http.Request) {
	c, ok := requireAuth(w, r)
	if !ok {
		return
	}
	merchant := zarinpalMerchant()
	if merchant == "" {
		writeErr(w, 503, "درگاه پرداخت پیکربندی نشده")
		return
	}

	var body struct {
		OrderID  string `json:"orderId"`
		Callback string `json:"callback"`
		Amount   int    `json:"amount"`
	}
	if err := json.NewDecoder(r.Body).Decode(&body); err != nil {
		writeErr(w, 400, "invalid request")
		return
	}
	if body.Amount <= 0 {
		writeErr(w, 400, "invalid amount")
		return
	}

	payload := zarinpalRequestPayload(
		merchant,
		body.Amount,
		zarinpalCallbackURL(body.Callback),
		"سفارش بارو شماره "+body.OrderID,
	)
	raw, err := postZarinpal(zarinpalRequestURL(), payload)
	if err != nil {
		log.Printf("zarinpal request error: %v", err)
		writeErr(w, 502, "payment gateway unavailable")
		return
	}
	authority, code, err := parseZarinpalRequestBody(raw)
	if err != nil {
		writeErr(w, 502, "invalid gateway response")
		return
	}
	if code != 100 || authority == "" {
		log.Printf("zarinpal request rejected code=%d", code)
		writeErr(w, 400, fmt.Sprintf("payment error: status %d", code))
		return
	}

	if body.OrderID != "" {
		ctx := context.Background()
		if _, err := db.Pool.Exec(ctx,
			`UPDATE orders SET payment_ref_id=$1, payment_method='online' WHERE id=$2 AND customer_id=$3`,
			authority, body.OrderID, c.Sub); err != nil {
			log.Printf("update order ref: %v", err)
		}
	}

	writeJSON(w, 200, map[string]any{
		"authority":  authority,
		"paymentUrl": zarinpalStartPayURL(authority),
	})
}

func ZarinpalVerify(w http.ResponseWriter, r *http.Request) {
	authority := r.URL.Query().Get("Authority")
	status := r.URL.Query().Get("Status")

	if authority == "" {
		writeErr(w, 400, "missing authority")
		return
	}
	if status == "NOK" || status == "Canceled" {
		writeJSON(w, 200, map[string]any{"status": "cancelled", "message": "پرداخت لغو شد"})
		return
	}

	merchant := zarinpalMerchant()
	if merchant == "" {
		writeJSON(w, 200, map[string]any{"status": "error", "message": "درگاه پرداخت پیکربندی نشده"})
		return
	}

	var amount int
	var orderID string
	if err := db.Pool.QueryRow(context.Background(),
		`SELECT id, quoted_price FROM orders WHERE payment_ref_id=$1 AND payment_method='online'`, authority).Scan(&orderID, &amount); err != nil {
		log.Printf("order not found for authority: %v", err)
		writeJSON(w, 200, map[string]any{"status": "error", "message": "سفارش یافت نشد"})
		return
	}

	payload, _ := json.Marshal(map[string]any{
		"merchant_id": merchant,
		"authority":   authority,
		"amount":      amount,
	})
	raw, err := postZarinpal(zarinpalVerifyURL(), payload)
	if err != nil {
		log.Printf("zarinpal verify error: %v", err)
		writeJSON(w, 200, map[string]any{"status": "error", "message": "خطا در تأیید پرداخت"})
		return
	}
	refID, code, err := parseZarinpalVerifyBody(raw)
	if err != nil {
		writeJSON(w, 200, map[string]any{"status": "error", "message": "پاسخ نامعتبر"})
		return
	}

	if code == 100 || code == 101 {
		if _, err := db.Pool.Exec(context.Background(),
			`UPDATE orders SET payment_status='paid', payment_ref_id=$1, status='placed' WHERE id=$2`,
			refID, orderID); err != nil {
			log.Printf("mark paid: %v", err)
		}
		writeJSON(w, 200, map[string]any{"status": "success", "refId": refID, "message": "پرداخت موفق"})
		return
	}
	writeJSON(w, 200, map[string]any{"status": "failed", "message": "پرداخت ناموفق"})
}

package handlers

import (
	"bytes"
	"context"
	"encoding/json"
	"errors"
	"fmt"
	"log"
	"net/http"
	"os"
	"strings"
	"time"

	"github.com/barrow/api/internal/db"
	"github.com/jackc/pgx/v5"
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

func zarinpalTopup(w http.ResponseWriter, userID string, rawAmount int, merchant string) {
	amount, err := gatewayAmount(rawAmount)
	if err != nil {
		writeErr(w, 400, "مبلغ شارژ نامعتبر است")
		return
	}
	payload := zarinpalRequestPayload(
		merchant,
		amount,
		zarinpalCallbackURL(""),
		"شارژ کیف پول بارو",
	)
	raw, err := postZarinpal(zarinpalRequestURL(), payload)
	if err != nil {
		log.Printf("zarinpal topup request error: %v", err)
		writeErr(w, 502, "payment gateway unavailable")
		return
	}
	authority, code, err := parseZarinpalRequestBody(raw)
	if err != nil {
		writeErr(w, 502, "invalid gateway response")
		return
	}
	if code != 100 || authority == "" {
		log.Printf("zarinpal topup rejected code=%d", code)
		writeErr(w, 400, fmt.Sprintf("payment error: status %d", code))
		return
	}
	ctx := context.Background()
	if err := db.CancelPendingTopups(ctx, db.Pool, userID); err != nil {
		log.Printf("cancel pending topups: %v", err)
	}
	if err := db.InsertTopupPayment(ctx, db.Pool, userID, authority, amount); err != nil {
		log.Printf("insert topup payment: %v", err)
		writeErr(w, 500, "ثبت پرداخت ناموفق بود")
		return
	}
	writeJSON(w, 200, map[string]any{
		"authority":  authority,
		"paymentUrl": zarinpalStartPayURL(authority),
	})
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
	intent, err := parsePayIntent(body.OrderID, body.Amount)
	if err != nil {
		writeErr(w, 400, "مبلغ یا سفارش نامعتبر است")
		return
	}

	ctx := context.Background()
	if intent == payIntentTopup {
		zarinpalTopup(w, c.Sub, body.Amount, merchant)
		return
	}

	order, err := db.GetOrder(ctx, db.Pool, body.OrderID)
	if err != nil {
		writeErr(w, 404, "سفارش یافت نشد")
		return
	}
	if order.CustomerID != c.Sub {
		writeErr(w, 404, "سفارش یافت نشد")
		return
	}
	if order.Status == "cancelled" {
		writeErr(w, 400, "سفارش لغو شده")
		return
	}
	if order.PaymentStatus == "paid" {
		writeErr(w, 409, "این سفارش قبلاً پرداخت شده")
		return
	}
	if !canRequestGateway(order.Status, order.PaymentStatus, order.PaymentMethod, order.PaidBy) {
		writeErr(w, 409, "پرداخت پس از قبول سفیر انجام می‌شود")
		return
	}

	amount, err := gatewayAmount(payableFare(order.QuotedPrice, order.FinalPrice))
	if err != nil {
		writeErr(w, 400, "مبلغ سفارش نامعتبر است")
		return
	}

	payload := zarinpalRequestPayload(
		merchant,
		amount,
		zarinpalCallbackURL(body.Callback),
		"سفارش بارو شماره "+order.OrderNumber,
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

	if err := db.CancelPendingPayments(ctx, db.Pool, order.ID); err != nil {
		log.Printf("cancel pending payments: %v", err)
	}
	if err := db.InsertPayment(ctx, db.Pool, order.ID, authority, amount); err != nil {
		log.Printf("insert payment: %v", err)
		writeErr(w, 500, "ثبت پرداخت ناموفق بود")
		return
	}
	if err := db.BindOrderPaymentAuthority(ctx, db.Pool, order.ID, c.Sub, authority); err != nil {
		log.Printf("bind authority: %v", err)
		writeErr(w, 409, "این سفارش قبلاً پرداخت شده")
		return
	}

	writeJSON(w, 200, map[string]any{
		"authority":  authority,
		"paymentUrl": zarinpalStartPayURL(authority),
	})
}

func loadVerifyTarget(ctx context.Context, authority string) (payment *db.Payment, orderID string, amount int, paymentStatus, storedRef string) {
	p, err := db.GetPaymentByAuthority(ctx, db.Pool, authority)
	if err == nil {
		ref := ""
		if p.RefID != nil {
			ref = *p.RefID
		}
		status := p.Status
		if status == "verified" {
			status = "paid"
		}
		order, oerr := db.GetOrder(ctx, db.Pool, p.OrderID)
		if oerr == nil && order.PaymentStatus == "paid" {
			status = "paid"
		}
		return p, p.OrderID, p.Amount, status, ref
	}

	var quoted int
	var payStatus string
	if err := db.Pool.QueryRow(ctx,
		`SELECT id, quoted_price, COALESCE(payment_status::text, 'pending')
		 FROM orders WHERE payment_ref_id=$1 AND payment_method='online'`,
		authority).Scan(&orderID, &quoted, &payStatus); err != nil {
		return nil, "", 0, "", ""
	}
	_ = db.InsertPayment(ctx, db.Pool, orderID, authority, quoted)
	p, _ = db.GetPaymentByAuthority(ctx, db.Pool, authority)
	return p, orderID, quoted, payStatus, ""
}

func ZarinpalVerify(w http.ResponseWriter, r *http.Request) {
	authority := strings.TrimSpace(r.URL.Query().Get("Authority"))
	status := r.URL.Query().Get("Status")

	if authority == "" {
		writeErr(w, 400, "missing authority")
		return
	}

	ctx := context.Background()
	payment, orderID, amount, paymentStatus, storedRef := loadVerifyTarget(ctx, authority)
	if payment == nil && orderID == "" {
		log.Printf("order not found for authority")
		writeJSON(w, 200, map[string]any{"status": "error", "message": "سفارش یافت نشد"})
		return
	}
	isTopup := payment != nil && payment.Purpose == "wallet_topup"

	switch decideVerifyBeforeGateway(status, paymentStatus) {
	case verifyAlreadyPaid:
		if isTopup {
			writeJSON(w, 200, map[string]any{"status": "success", "refId": storedRef, "message": "شارژ کیف پول موفق"})
			return
		}
		if err := db.MarkOrderPaid(ctx, db.Pool, orderID, paidPaymentRef(authority, storedRef)); err != nil {
			log.Printf("heal paid order: %v", err)
		}
		writeJSON(w, 200, map[string]any{"status": "success", "refId": storedRef, "orderId": orderID, "message": "پرداخت موفق"})
		return
	case verifyCancel:
		if payment != nil {
			if err := db.MarkPaymentCancelled(ctx, db.Pool, authority); err != nil {
				log.Printf("cancel payment: %v", err)
			}
		}
		if !isTopup && orderID != "" {
			if err := db.MarkOrderPaymentFailed(ctx, db.Pool, orderID); err != nil {
				log.Printf("fail order payment: %v", err)
			}
		}
		writeJSON(w, 200, map[string]any{"status": "cancelled", "message": "پرداخت لغو شد"})
		return
	}

	merchant := zarinpalMerchant()
	if merchant == "" {
		writeJSON(w, 200, map[string]any{"status": "error", "message": "درگاه پرداخت پیکربندی نشده"})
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

	if decideVerifyAfterGateway(code) == "success" {
		if payment != nil {
			if err := db.MarkPaymentVerified(ctx, db.Pool, authority, refID); err != nil && !errors.Is(err, pgx.ErrNoRows) {
				log.Printf("mark payment verified: %v", err)
			}
		}
		if isTopup {
			if payment != nil && payment.UserID != "" {
				if err := db.CreditWalletOnce(ctx, db.Pool, payment.UserID, amount, "شارژ کیف پول", authority); err != nil {
					log.Printf("credit wallet: %v", err)
					writeJSON(w, 200, map[string]any{"status": "error", "message": "شارژ کیف پول ثبت نشد"})
					return
				}
			}
			writeJSON(w, 200, map[string]any{"status": "success", "refId": refID, "message": "شارژ کیف پول موفق"})
			return
		}
		if err := db.MarkOrderPaid(ctx, db.Pool, orderID, paidPaymentRef(authority, refID)); err != nil {
			log.Printf("mark paid: %v", err)
		}
		writeJSON(w, 200, map[string]any{"status": "success", "refId": refID, "orderId": orderID, "message": "پرداخت موفق"})
		return
	}
	if payment != nil {
		if err := db.MarkPaymentFailed(ctx, db.Pool, authority); err != nil {
			log.Printf("fail payment: %v", err)
		}
	}
	if !isTopup && orderID != "" {
		if err := db.MarkOrderPaymentFailed(ctx, db.Pool, orderID); err != nil {
			log.Printf("fail order payment: %v", err)
		}
	}
	writeJSON(w, 200, map[string]any{"status": "failed", "message": "پرداخت ناموفق"})
}

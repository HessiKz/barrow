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

var zarinpalHTTP = &http.Client{Timeout: 10 * time.Second}

func zarinpalMerchant() string {
	return strings.TrimSpace(os.Getenv("ZARINPAL_MERCHANT_ID"))
}

type zarinpalModeKind string

const (
	zarinpalOff     zarinpalModeKind = ""
	zarinpalLive    zarinpalModeKind = "live"
	zarinpalSandbox zarinpalModeKind = "sandbox"
)

// zarinpalMode never guesses: real cards are charged only when ZARINPAL_LIVE=true
// says so, and contradicting settings turn payments off.
func zarinpalMode() zarinpalModeKind {
	live := strings.ToLower(strings.TrimSpace(os.Getenv("ZARINPAL_LIVE")))
	sandbox := os.Getenv("ZARINPAL_SANDBOX") == "1"
	switch {
	case live == "true" && !sandbox:
		return zarinpalLive
	case live == "false" || (live == "" && sandbox):
		return zarinpalSandbox
	}
	return zarinpalOff
}

func zarinpalUseSandbox() bool { return zarinpalMode() != zarinpalLive }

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
	if base := strings.TrimRight(os.Getenv("ZARINPAL_STARTPAY_BASE"), "/"); base != "" {
		return base + "/" + authority
	}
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

const maxTopupToman = 50_000_000

// walletEnabled switches both spending the wallet and charging it. While money
// cannot be spent from the wallet, no more is collected into it. Callbacks for
// top-ups already started still credit, and courier earnings are unaffected.
const walletEnabled = false

func zarinpalTopup(w http.ResponseWriter, userID string, rawAmount int, merchant string) {
	amount, err := gatewayAmount(rawAmount)
	if err != nil || amount > maxTopupToman {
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
	var body struct {
		OrderID  string `json:"orderId"`
		Callback string `json:"callback"`
		Amount   int    `json:"amount"`
	}
	decodeErr := json.NewDecoder(r.Body).Decode(&body)
	// Any request without an order is a top-up, whatever its amount.
	if decodeErr == nil && strings.TrimSpace(body.OrderID) == "" && !walletEnabled {
		writeJSON(w, 503, map[string]string{"error": "شارژ کیف پول فعلاً غیرفعال است", "code": "wallet_disabled"})
		return
	}
	merchant := zarinpalMerchant()
	if merchant == "" || zarinpalMode() == zarinpalOff {
		log.Printf("zarinpal: refusing payment request: merchant set=%t, set exactly one of ZARINPAL_LIVE=true|false or ZARINPAL_SANDBOX=1", merchant != "")
		writeErr(w, 503, "درگاه پرداخت پیکربندی نشده")
		return
	}
	if decodeErr != nil {
		writeErr(w, 400, "invalid request")
		return
	}
	intent, err := parsePayIntent(body.OrderID, body.Amount)
	if err != nil {
		writeErr(w, 400, "مبلغ یا سفارش نامعتبر است")
		return
	}

	ctx := r.Context()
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
	if !noPaymentInDoubt(w, r, order.ID) {
		return
	}
	if !canRequestGateway(order.Status, order.PaymentStatus, order.PaymentMethod, order.PaidBy) {
		writeErr(w, 409, "پرداخت پس از قبول سفیر انجام می‌شود")
		return
	}

	amount, err := gatewayAmount(db.Fare(order))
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

// adoptLegacyAuthority records a payment row for an order bound to an authority
// before payments were tracked in their own table.
func adoptLegacyAuthority(ctx context.Context, authority string) {
	var orderID string
	var amount int
	if err := db.Pool.QueryRow(ctx,
		`SELECT id, COALESCE(NULLIF(final_price, 0), quoted_price)::int
		 FROM orders WHERE payment_ref_id=$1 AND payment_method='online' AND payment_status IS DISTINCT FROM 'paid'`,
		authority).Scan(&orderID, &amount); err != nil {
		return
	}
	if err := db.InsertPayment(ctx, db.Pool, orderID, authority, amount); err != nil {
		log.Printf("adopt legacy payment: %v", err)
	}
}

func ZarinpalVerify(w http.ResponseWriter, r *http.Request) {
	authority := strings.TrimSpace(r.URL.Query().Get("Authority"))
	status := r.URL.Query().Get("Status")

	if authority == "" || len(authority) > 64 {
		writeErr(w, 400, "missing authority")
		return
	}
	if !allowIP(verifyIPLimit, r) {
		writeErr(w, 429, tooManyFA)
		return
	}

	ctx := r.Context()
	payment, err := db.GetPaymentByAuthority(ctx, db.Pool, authority)
	if errors.Is(err, pgx.ErrNoRows) {
		adoptLegacyAuthority(ctx, authority)
		payment, err = db.GetPaymentByAuthority(ctx, db.Pool, authority)
	}
	if err != nil {
		if !errors.Is(err, pgx.ErrNoRows) {
			log.Printf("load payment: %v", err)
		}
		writeJSON(w, 200, map[string]any{"status": "error", "message": "سفارش یافت نشد"})
		return
	}
	isTopup := payment.Purpose == "wallet_topup"
	paid := func(refID string) {
		body := map[string]any{"status": "success", "refId": refID, "message": "پرداخت موفق"}
		if isTopup {
			body["message"] = "شارژ کیف پول موفق"
		} else {
			body["orderId"] = payment.OrderID
		}
		writeJSON(w, 200, body)
	}

	ref := ""
	if payment.RefID != nil {
		ref = *payment.RefID
	}
	current := payment.Status
	if current == "verified" {
		current = "paid"
	}
	switch decideVerifyBeforeGateway(status, current) {
	case verifyAlreadyPaid:
		paid(ref)
		return
	case verifyCancel:
		if err := db.CancelGatewayPayment(ctx, db.Pool, authority, payment.OrderID); err != nil {
			log.Printf("cancel payment: %v", err)
		}
		writeJSON(w, 200, map[string]any{"status": "cancelled", "message": "پرداخت لغو شد"})
		return
	}

	merchant := zarinpalMerchant()
	if merchant == "" || zarinpalMode() == zarinpalOff {
		log.Printf("zarinpal: cannot verify, gateway is not configured")
		writeJSON(w, 200, map[string]any{"status": "error", "message": "درگاه پرداخت پیکربندی نشده"})
		return
	}

	// A browser that disconnects must not abandon a verification halfway.
	outcome, refID, err := db.ConfirmGatewayPayment(context.WithoutCancel(ctx), db.Pool, authority, gatewayVerifier(merchant))
	if err != nil {
		log.Printf("zarinpal verify error: %v", err)
		writeJSON(w, 200, map[string]any{"status": "error", "message": "خطا در تأیید پرداخت"})
		return
	}
	switch outcome {
	case db.GatewayPaid, db.GatewayAlreadyPaid:
		paid(refID)
	case db.GatewayUnknown:
		writeJSON(w, 200, map[string]any{"status": "error", "code": codePaymentCheckPending, "orderId": payment.OrderID,
			"message": "نتیجهٔ پرداخت هنوز از درگاه نرسیده است. دوباره پرداخت نکنید؛ چند دقیقه دیگر وضعیت سفارش را ببینید."})
	case db.GatewayToRefund:
		writeJSON(w, 200, map[string]any{"status": "cancelled", "orderId": payment.OrderID,
			"message": "مبلغ دریافت شد ولی این سفارش دیگر به آن نیاز ندارد؛ بازگشت وجه ثبت شد."})
	case db.GatewayNotNeeded:
		writeJSON(w, 200, map[string]any{"status": "cancelled", "orderId": payment.OrderID,
			"message": "این سفارش دیگر پرداخت آنلاین لازم ندارد. اگر مبلغی از حساب شما کم شده، بانک آن را برمی‌گرداند."})
	default:
		writeJSON(w, 200, map[string]any{"status": "failed", "message": "پرداخت ناموفق"})
	}
}

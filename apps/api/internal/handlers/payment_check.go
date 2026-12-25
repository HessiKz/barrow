package handlers

import (
	"bytes"
	"context"
	"encoding/json"
	"log"
	"net/http"

	"github.com/barrow/api/internal/db"
)

const codePaymentCheckPending = "payment_check_pending"

// -51 ("payment unsuccessful") is the one code in ZarinPal's error list that
// says no money was taken. -53, -54 and -55 (other merchant, bad authority, not
// found) can come from a wrong merchant id or mode, so they are no answer.
const zarinpalUnpaid = -51

func zarinpalAnswer(raw []byte) (refID string, answer db.GatewayAnswer) {
	// data and errors are each either an object or an empty array.
	var env struct {
		Data   json.RawMessage `json:"data"`
		Errors json.RawMessage `json:"errors"`
	}
	if json.Unmarshal(raw, &env) != nil {
		return "", db.AnswerUnknown
	}
	var data zarinpalData
	var failure struct {
		Code int `json:"code"`
	}
	if bytes.HasPrefix(bytes.TrimSpace(env.Data), []byte("{")) && json.Unmarshal(env.Data, &data) != nil {
		return "", db.AnswerUnknown
	}
	if bytes.HasPrefix(bytes.TrimSpace(env.Errors), []byte("{")) && json.Unmarshal(env.Errors, &failure) != nil {
		return "", db.AnswerUnknown
	}
	switch {
	case decideVerifyAfterGateway(data.Code) == "success":
		return refIDString(data.RefID), db.AnswerPaid
	case data.Code == zarinpalUnpaid || failure.Code == zarinpalUnpaid:
		return "", db.AnswerRejected
	}
	return "", db.AnswerUnknown
}

func gatewayVerifier(merchant string) db.VerifyFunc {
	return func(authority string, amount int) (string, db.GatewayAnswer) {
		payload, _ := json.Marshal(map[string]any{"merchant_id": merchant, "authority": authority, "amount": amount})
		raw, err := postZarinpal(zarinpalVerifyURL(), payload)
		if err != nil {
			log.Printf("zarinpal verify: %v", err)
			return "", db.AnswerUnknown
		}
		return zarinpalAnswer(raw)
	}
}

// checkPayment asks the gateway about one unanswered payment.
func checkPayment(ctx context.Context, authority string) db.GatewayOutcome {
	merchant := zarinpalMerchant()
	if merchant == "" || zarinpalMode() == zarinpalOff {
		return db.GatewayUnknown
	}
	outcome, _, err := db.ConfirmGatewayPayment(context.WithoutCancel(ctx), dbPool(), authority, gatewayVerifier(merchant))
	if err != nil {
		log.Printf("payment check: %v", err)
		return db.GatewayUnknown
	}
	return outcome
}

// resolvePaymentChecks asks again about an order's unanswered payments and
// reports whether one of them turned out to have paid for the order.
func resolvePaymentChecks(ctx context.Context, orderID string) (paid bool) {
	authorities, err := db.UnansweredPayments(ctx, dbPool(), orderID)
	if err != nil {
		log.Printf("payment check: %v", err)
		return false
	}
	// The newest few are enough to answer someone who is waiting.
	if len(authorities) > 2 {
		authorities = authorities[len(authorities)-2:]
	}
	for _, a := range authorities {
		if checkPayment(ctx, a) == db.GatewayPaid {
			paid = true
		}
	}
	return paid
}

// reconcilePayments settles unanswered payments in the background.
func reconcilePayments(ctx context.Context) {
	authorities, err := db.DuePaymentChecks(ctx, dbPool(), 10)
	if err != nil {
		if ctx.Err() == nil {
			log.Printf("payment checks: %v", err)
		}
		return
	}
	for _, a := range authorities {
		if ctx.Err() != nil {
			return
		}
		checkPayment(ctx, a)
	}
}

func writePaymentCheckPending(w http.ResponseWriter) {
	writeJSON(w, http.StatusConflict, map[string]string{
		"error": "نتیجهٔ پرداخت آنلاین این سفارش هنوز مشخص نیست. برای جلوگیری از پرداخت دوباره، چند دقیقه دیگر تلاش کنید",
		"code":  codePaymentCheckPending,
	})
}

// noPaymentInDoubt is checked before starting another way of paying.
func noPaymentInDoubt(w http.ResponseWriter, r *http.Request, orderID string) bool {
	if resolvePaymentChecks(r.Context(), orderID) {
		writeErr(w, 409, "این سفارش قبلاً پرداخت شده")
		return false
	}
	hold, err := db.PaymentCheckHolds(r.Context(), dbPool(), orderID)
	if err != nil {
		writeErr(w, 500, "بررسی پرداخت ناموفق بود")
		return false
	}
	if hold {
		writePaymentCheckPending(w)
		return false
	}
	return true
}

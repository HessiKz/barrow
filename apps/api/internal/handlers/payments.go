package handlers

import (
	"bytes"
	"context"
	"encoding/json"
	"fmt"
	"log"
	"net/http"
	"os"

	"github.com/barrow/api/internal/db"
)

type zarinpalReq struct {
	MerchantID  string `json:"MerchantID"`
	Amount      int    `json:"Amount"`
	CallbackURL string `json:"CallbackURL"`
	Description string `json:"Description"`
}

type zarinpalResp struct {
	Status    int    `json:"Status"`
	Authority string `json:"Authority"`
	Errors    []struct {
		Code string `json:"code"`
	} `json:"errors"`
}

func zarinpalMerchant() string {
	m := os.Getenv("ZARINPAL_MERCHANT_ID")
	if m == "" {
		m = "00000000-0000-0000-0000-000000000000"
	}
	return m
}

func zarinpalBase() string {
	return "https://sandbox.zarinpal.com/pg/rest/WebGate"
}

func ZarinpalRequest(w http.ResponseWriter, r *http.Request) {
	c, ok := requireAuth(w, r)
	if !ok {
		return
	}
	var body struct {
		OrderID    string `json:"orderId"`
		Callback   string `json:"callback"`
		Amount     int    `json:"amount"`
	}
	if err := json.NewDecoder(r.Body).Decode(&body); err != nil {
		writeErr(w, 400, "invalid request")
		return
	}

	if body.Amount <= 0 {
		writeErr(w, 400, "invalid amount")
		return
	}

	callbackURL := body.Callback
	if callbackURL == "" {
		callbackURL = os.Getenv("ZARINPAL_CALLBACK_URL")
	}
	if callbackURL == "" {
		callbackURL = "http://localhost:3000/payment/callback"
	}

	payload := zarinpalReq{
		MerchantID:  zarinpalMerchant(),
		Amount:      body.Amount,
		CallbackURL: callbackURL,
		Description: "سفارش بارو شماره " + body.OrderID,
	}
	b, _ := json.Marshal(payload)
	resp, err := http.Post(zarinpalBase()+"/PaymentRequest.json", "application/json", bytes.NewReader(b))
	if err != nil {
		log.Printf("zarinpal request error: %v", err)
		writeErr(w, 502, "payment gateway unavailable")
		return
	}
	defer resp.Body.Close()
	var zResp zarinpalResp
	if err := json.NewDecoder(resp.Body).Decode(&zResp); err != nil {
		writeErr(w, 502, "invalid gateway response")
		return
	}

	if zResp.Status != 100 {
		writeErr(w, 400, fmt.Sprintf("payment error: status %d", zResp.Status))
		return
	}

	if body.OrderID != "" {
		ctx := context.Background()
		if _, err := db.Pool.Exec(ctx,
			`UPDATE orders SET payment_ref_id=$1, payment_method='online' WHERE id=$2 AND customer_id=$3`,
			zResp.Authority, body.OrderID, c.Sub); err != nil {
			log.Printf("update order ref: %v", err)
		}
	}

	writeJSON(w, 200, map[string]any{
		"authority": zResp.Authority,
		"paymentUrl": zarinpalBase() + "/StartPay/" + zResp.Authority,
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

	// find order by authority to get amount
	var amount int
	var orderID string
	if err := db.Pool.QueryRow(context.Background(),
		`SELECT id, quoted_price FROM orders WHERE payment_ref_id=$1 AND payment_method='online'`, authority).Scan(&orderID, &amount); err != nil {
		log.Printf("order not found for authority %s: %v", authority, err)
		writeJSON(w, 200, map[string]any{"status": "error", "message": "سفارش یافت نشد"})
		return
	}

	payload := map[string]any{
		"MerchantID": zarinpalMerchant(),
		"Authority":  authority,
		"Amount":     amount,
	}
	b, _ := json.Marshal(payload)
	resp, err := http.Post(zarinpalBase()+"/PaymentVerification.json", "application/json", bytes.NewReader(b))
	if err != nil {
		log.Printf("zarinpal verify error: %v", err)
		writeJSON(w, 200, map[string]any{"status": "error", "message": "خطا در تأیید پرداخت"})
		return
	}
	defer resp.Body.Close()
	var vResp struct {
		Status int    `json:"Status"`
		RefID  string `json:"RefID"`
	}
	if err := json.NewDecoder(resp.Body).Decode(&vResp); err != nil {
		writeJSON(w, 200, map[string]any{"status": "error", "message": "پاسخ نامعتبر"})
		return
	}

	if vResp.Status == 101 || vResp.Status == 100 {
		db.Pool.Exec(context.Background(),
			`UPDATE orders SET payment_status='paid', payment_ref_id=$1, status='placed' WHERE id=$2`,
			vResp.RefID, orderID)
		writeJSON(w, 200, map[string]any{"status": "success", "refId": vResp.RefID, "message": "پرداخت موفق"})
	} else {
		writeJSON(w, 200, map[string]any{"status": "failed", "message": "پرداخت ناموفق"})
	}
}

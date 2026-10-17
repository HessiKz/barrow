package handlers

import (
	"errors"
	"strings"
)

const zarinpalMinIRT = 1000

const (
	payIntentOrder = "order"
	payIntentTopup = "topup"
)

var errInvalidGatewayAmount = errors.New("invalid amount")

func parsePayIntent(orderID string, amount int) (string, error) {
	if strings.TrimSpace(orderID) != "" {
		return payIntentOrder, nil
	}
	if amount >= zarinpalMinIRT {
		return payIntentTopup, nil
	}
	return "", errInvalidGatewayAmount
}

func canPayOrderWithWallet(status, paymentStatus, paidBy string) bool {
	if paymentStatus == "paid" || paymentStatus == "verified" {
		return false
	}
	if normalizePaidBy(paidBy) != "sender" {
		return false
	}
	switch status {
	case "matched", "picked_up", "weight_dispute_pending", "in_transit":
		return true
	default:
		return false
	}
}

func payableFare(quoted int, final *int) int {
	if final != nil && *final > 0 {
		return *final
	}
	return quoted
}

func gatewayAmount(quotedPrice int) (int, error) {
	amount := roundToman(quotedPrice)
	if amount < zarinpalMinIRT {
		return 0, errInvalidGatewayAmount
	}
	return amount, nil
}

func roundToman(price int) int {
	if price <= 0 {
		return 0
	}
	rounded := ((price + 500) / 1000) * 1000
	if rounded < 1000 {
		return 1000
	}
	return rounded
}

func orderVisibleToCouriers(paymentMethod *string, paymentStatus string) bool {
	_ = paymentMethod
	_ = paymentStatus
	return true
}

func canRequestGateway(status, paymentStatus string, method *string, paidBy string) bool {
	if paymentStatus == "paid" || paymentStatus == "verified" {
		return false
	}
	// Cash is settled with the courier. An unset method is chosen here, after accept.
	if method != nil && *method != "online" {
		return false
	}
	if normalizePaidBy(paidBy) != "sender" {
		return false
	}
	switch status {
	case "matched", "picked_up", "weight_dispute_pending", "in_transit":
		return true
	default:
		return false
	}
}

func normalizePaidBy(s string) string {
	if strings.ToLower(strings.TrimSpace(s)) == "recipient" {
		return "recipient"
	}
	return "sender"
}

func courierPaymentLabel(method *string, status, paidBy string) string {
	if status == "paid" {
		return "پرداخت شده"
	}
	who := "فرستنده"
	if normalizePaidBy(paidBy) == "recipient" {
		who = "گیرنده"
	}
	if method != nil && *method == "online" {
		return "در انتظار پرداخت آنلاین (" + who + ")"
	}
	if method != nil && *method == "wallet" {
		return "پرداخت از کیف پول (" + who + ")"
	}
	if method != nil && *method == "cash" {
		return "نقدی هنگام تحویل (" + who + ")"
	}
	return "پرداخت پس از قبول سفیر"
}

func courierLocationValid(_ string, lat, lng float64) bool {
	return lat >= -90 && lat <= 90 && lng >= -180 && lng <= 180
}

type verifyAction string

const (
	verifyAlreadyPaid verifyAction = "already_paid"
	verifyCancel      verifyAction = "cancel"
	verifyCallGateway verifyAction = "call_gateway"
)

func decideVerifyBeforeGateway(queryStatus, paymentStatus string) verifyAction {
	if paymentStatus == "paid" || paymentStatus == "verified" {
		return verifyAlreadyPaid
	}
	switch strings.ToUpper(strings.TrimSpace(queryStatus)) {
	case "NOK", "CANCELED", "CANCELLED":
		return verifyCancel
	default:
		return verifyCallGateway
	}
}

func decideVerifyAfterGateway(code int) string {
	if code == 100 || code == 101 {
		return "success"
	}
	return "failed"
}

func paidPaymentRef(authority, _ string) string {
	return authority
}

func normalizeCreatePaymentMethod(m string) *string {
	switch strings.ToLower(strings.TrimSpace(m)) {
	case "online":
		s := "online"
		return &s
	case "cash":
		s := "cash"
		return &s
	default:
		return nil
	}
}

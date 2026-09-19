package handlers

import (
	"errors"
	"strings"
)

const zarinpalMinIRT = 1000

var errInvalidGatewayAmount = errors.New("invalid amount")

func gatewayAmount(quotedPrice int) (int, error) {
	if quotedPrice < zarinpalMinIRT {
		return 0, errInvalidGatewayAmount
	}
	return quotedPrice, nil
}

func orderVisibleToCouriers(paymentMethod *string, paymentStatus string) bool {
	if paymentMethod != nil && *paymentMethod == "online" {
		return paymentStatus == "paid"
	}
	return true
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

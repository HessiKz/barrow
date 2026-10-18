package handlers

import (
	"errors"
	"strings"
	"unicode"
)

type commissionInput struct {
	Type  string
	Value int
}

type fareSplit struct {
	Commission int
	Payout     int
}

func splitFare(fare int, rule *commissionInput, defaultPct int) fareSplit {
	if fare < 0 {
		fare = 0
	}
	commission := 0
	if rule != nil && rule.Value > 0 {
		if strings.EqualFold(rule.Type, "flat") {
			commission = rule.Value
		} else {
			commission = fare * rule.Value / 100
		}
	} else if defaultPct > 0 {
		commission = fare * defaultPct / 100
	}
	if commission > fare {
		commission = fare
	}
	if commission < 0 {
		commission = 0
	}
	return fareSplit{Commission: commission, Payout: fare - commission}
}

// Cash stays in the courier's hand, so the wallet only loses the platform fee.
// Any other collected fare is paid out to the courier as credit.
func courierWalletEffect(method string, commission, payout int) (kind string, amount int) {
	if strings.EqualFold(strings.TrimSpace(method), "cash") {
		if commission <= 0 {
			return "", 0
		}
		return "debit", commission
	}
	if payout <= 0 {
		return "", 0
	}
	return "credit", payout
}

func referralShare(commission, pct int) int {
	if commission <= 0 || pct <= 0 {
		return 0
	}
	if pct > 100 {
		pct = 100
	}
	return commission * pct / 100
}

var (
	errBadCard  = errors.New("شماره کارت باید ۱۶ رقم باشد")
	errBadSheba = errors.New("شماره شبا باید با IR و ۲۴ رقم باشد")
	errActSelf  = errors.New("نمی‌توانید روی حساب خودتان این کار را انجام دهید")
)

func iranDigits(raw string) string {
	var b strings.Builder
	for _, r := range raw {
		switch r {
		case '۰', '٠':
			r = '0'
		case '۱', '١':
			r = '1'
		case '۲', '٢':
			r = '2'
		case '۳', '٣':
			r = '3'
		case '۴', '٤':
			r = '4'
		case '۵', '٥':
			r = '5'
		case '۶', '٦':
			r = '6'
		case '۷', '٧':
			r = '7'
		case '۸', '٨':
			r = '8'
		case '۹', '٩':
			r = '9'
		}
		if unicode.IsDigit(r) {
			b.WriteRune(r)
		}
	}
	return b.String()
}

func validateIranCard(raw string) error {
	d := iranDigits(raw)
	if len(d) != 16 {
		return errBadCard
	}
	return nil
}

func validateSheba(raw string) error {
	s := strings.ToUpper(strings.TrimSpace(raw))
	s = strings.ReplaceAll(s, " ", "")
	if strings.HasPrefix(s, "IR") {
		s = "IR" + iranDigits(s[2:])
	} else {
		s = "IR" + iranDigits(s)
	}
	if len(s) != 26 {
		return errBadSheba
	}
	return nil
}

func normalizeSheba(raw string) string {
	s := strings.ToUpper(strings.TrimSpace(raw))
	s = strings.ReplaceAll(s, " ", "")
	if strings.HasPrefix(s, "IR") {
		return "IR" + iranDigits(s[2:])
	}
	return "IR" + iranDigits(s)
}

func adminUserActionErr(actorID, targetID string, _ bool) error {
	if actorID == "" || targetID == "" {
		return errors.New("کاربر نامعتبر است")
	}
	if actorID == targetID {
		return errActSelf
	}
	return nil
}

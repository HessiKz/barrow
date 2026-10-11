package handlers

import (
	"context"
	"encoding/json"
	"errors"
	"log"
	"net/http"
	"strconv"
	"strings"
	"unicode"

	"github.com/barrow/api/internal/db"
)

var (
	errReferralDisabled = errors.New("کد معرف فعلاً غیرفعال است")
	errReferralSelf     = errors.New("نمی‌توانید کد خودتان را وارد کنید")
	errReferralUsed     = errors.New("برای این حساب قبلاً کد معرف ثبت شده")
	errReferralInvalid  = errors.New("کد معرف نامعتبر است")
)

type ReferralSettings struct {
	Enabled          bool
	CustomerReferrer int
	CustomerInvitee  int
	CourierReferrer  int
	CourierInvitee   int
}

func normalizeReferralCode(raw string) string {
	raw = strings.TrimSpace(raw)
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
		if unicode.IsLetter(r) || unicode.IsDigit(r) {
			b.WriteRune(unicode.ToUpper(r))
		}
	}
	out := b.String()
	if len(out) < 4 || len(out) > 16 {
		return ""
	}
	return out
}

func settingInt(m map[string]string, key string, fallback int) int {
	v := strings.TrimSpace(m[key])
	if v == "" {
		return fallback
	}
	n, err := strconv.Atoi(v)
	if err != nil || n < 0 {
		return fallback
	}
	return n
}

func parseReferralSettings(m map[string]string) ReferralSettings {
	if m == nil {
		m = map[string]string{}
	}
	return ReferralSettings{
		Enabled:          strings.ToLower(strings.TrimSpace(m["referral_enabled"])) != "false",
		CustomerReferrer: settingInt(m, "referral_customer_referrer_toman", 20000),
		CustomerInvitee:  settingInt(m, "referral_customer_invitee_toman", 10000),
		CourierReferrer:  settingInt(m, "referral_courier_referrer_toman", 30000),
		CourierInvitee:   settingInt(m, "referral_courier_invitee_toman", 15000),
	}
}

func referralBonuses(s ReferralSettings, referrerRole, inviteeRole string) (referrer, invitee int) {
	if referrerRole == "courier" {
		referrer = s.CourierReferrer
	} else {
		referrer = s.CustomerReferrer
	}
	if inviteeRole == "courier" {
		invitee = s.CourierInvitee
	} else {
		invitee = s.CustomerInvitee
	}
	return
}

func referralApplyErr(enabled bool, inviteeID, referrerID, already string) error {
	if !enabled {
		return errReferralDisabled
	}
	if inviteeID == "" || referrerID == "" {
		return errReferralInvalid
	}
	if inviteeID == referrerID {
		return errReferralSelf
	}
	if already != "" {
		return errReferralUsed
	}
	return nil
}

func loadReferralSettings(ctx context.Context) ReferralSettings {
	items, err := db.GetSettings(ctx, dbPool())
	if err != nil {
		return parseReferralSettings(nil)
	}
	return parseReferralSettings(items)
}

func tryApplyReferral(ctx context.Context, inviteeID, inviteeRole, rawCode string) error {
	code := normalizeReferralCode(rawCode)
	if code == "" {
		return errReferralInvalid
	}
	cfg := loadReferralSettings(ctx)
	referrerID, referrerRole, err := db.UserByReferralCode(ctx, dbPool(), code)
	if err != nil {
		return errReferralInvalid
	}
	already, err := db.ReferralClaimedBy(ctx, dbPool(), inviteeID)
	if err != nil {
		return err
	}
	if err := referralApplyErr(cfg.Enabled, inviteeID, referrerID, already); err != nil {
		return err
	}
	if err := db.ClaimReferral(ctx, dbPool(), inviteeID, referrerID); err != nil {
		if errors.Is(err, db.ErrReferralTaken) {
			return errReferralUsed
		}
		return err
	}
	refAmt, invAmt := referralBonuses(cfg, referrerRole, inviteeRole)
	if refAmt > 0 {
		if err := db.CreditWalletOnce(ctx, dbPool(), referrerID, refAmt, "پاداش دعوت از دوستان", "ref:referrer:"+inviteeID); err != nil {
			log.Printf("referral credit referrer: %v", err)
		}
	}
	if invAmt > 0 {
		if err := db.CreditWalletOnce(ctx, dbPool(), inviteeID, invAmt, "هدیه کد معرف", "ref:invitee:"+inviteeID); err != nil {
			log.Printf("referral credit invitee: %v", err)
		}
	}
	return nil
}

func GetReferral(w http.ResponseWriter, r *http.Request) {
	c, ok := requireAuth(w, r)
	if !ok {
		return
	}
	ctx := r.Context()
	code, err := db.EnsureReferralCode(ctx, dbPool(), c.Sub)
	if err != nil {
		writeErr(w, 500, "کد معرف ساخته نشد")
		return
	}
	claimed, _ := db.ReferralClaimedBy(ctx, dbPool(), c.Sub)
	cfg := loadReferralSettings(ctx)
	refAmt, invAmt := referralBonuses(cfg, c.Role, c.Role)
	writeJSON(w, 200, map[string]any{
		"code":             code,
		"used":             claimed != "",
		"enabled":          cfg.Enabled,
		"referrerBonus":    refAmt,
		"inviteeBonus":     invAmt,
		"customerReferrer": cfg.CustomerReferrer,
		"customerInvitee":  cfg.CustomerInvitee,
		"courierReferrer":  cfg.CourierReferrer,
		"courierInvitee":   cfg.CourierInvitee,
	})
}

func ApplyReferral(w http.ResponseWriter, r *http.Request) {
	c, ok := requireAuth(w, r)
	if !ok {
		return
	}
	var body struct {
		Code string `json:"code"`
	}
	if err := json.NewDecoder(r.Body).Decode(&body); err != nil {
		writeErr(w, 400, "درخواست نامعتبر است")
		return
	}
	role := c.Role
	if u, err := db.GetUserByID(r.Context(), dbPool(), c.Sub); err == nil {
		role = u.Role
	}
	if err := tryApplyReferral(r.Context(), c.Sub, role, body.Code); err != nil {
		writeErr(w, 400, err.Error())
		return
	}
	writeJSON(w, 200, map[string]any{"ok": true})
}

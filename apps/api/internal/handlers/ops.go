package handlers

import (
	"context"
	"encoding/json"
	"errors"
	"log"
	"net/http"
	"strings"

	"github.com/barrow/api/internal/db"
	"github.com/barrow/api/internal/types"
	"github.com/go-chi/chi/v5"
	"github.com/jackc/pgx/v5"
)

func SaveCourierBank(w http.ResponseWriter, r *http.Request) {
	c, ok := requireCourierActor(w, r)
	if !ok {
		return
	}
	var body struct {
		CardNumber string `json:"cardNumber"`
		Sheba      string `json:"sheba"`
	}
	if err := json.NewDecoder(r.Body).Decode(&body); err != nil {
		writeErr(w, 400, "invalid request")
		return
	}
	if err := validateIranCard(body.CardNumber); err != nil {
		writeErr(w, 400, err.Error())
		return
	}
	if err := validateSheba(body.Sheba); err != nil {
		writeErr(w, 400, err.Error())
		return
	}
	card := iranDigits(body.CardNumber)
	sheba := normalizeSheba(body.Sheba)
	if err := db.SaveCourierBank(r.Context(), dbPool(), c.Sub, card, sheba); err != nil {
		if errors.Is(err, pgx.ErrNoRows) {
			writeErr(w, 404, "ابتدا پرونده سفیر را کامل کنید")
			return
		}
		writeErr(w, 500, "ذخیره نشد")
		return
	}
	writeJSON(w, 200, map[string]any{"ok": true, "cardNumber": card, "sheba": sheba})
}

func RequestPayout(w http.ResponseWriter, r *http.Request) {
	c, ok := requireCourierActor(w, r)
	if !ok {
		return
	}
	card, sheba, err := db.GetCourierBank(r.Context(), dbPool(), c.Sub)
	if err != nil || card == "" || sheba == "" {
		writeErr(w, 400, "اول شماره کارت و شبا را ذخیره کنید")
		return
	}
	_, balance, err := db.GetWallet(r.Context(), dbPool(), c.Sub)
	if err != nil {
		writeErr(w, 500, "کیف پول در دسترس نیست")
		return
	}
	if balance < 1000 {
		writeErr(w, 400, "موجودی برای تسویه کافی نیست")
		return
	}
	payload, _ := json.Marshal(map[string]any{
		"amount":     balance,
		"cardNumber": card,
		"sheba":      sheba,
	})
	msg := "درخواست تسویه " + itoa(balance) + " تومان\nکارت: " + card + "\nشبا: " + sheba
	id, err := db.CreateTicketKind(r.Context(), dbPool(), c.Sub, "درخواست تسویه حساب", msg, "payout", payload)
	if err != nil {
		log.Printf("payout ticket: %v", err)
		writeErr(w, 500, "ثبت درخواست تسویه ناموفق بود")
		return
	}
	writeJSON(w, 201, map[string]any{"id": id, "amount": balance})
}

func itoa(n int) string {
	return strings.TrimSpace(strings.Replace(jsonNumber(n), "\"", "", -1))
}

func jsonNumber(n int) string {
	b, _ := json.Marshal(n)
	return string(b)
}

func GetCourierBank(w http.ResponseWriter, r *http.Request) {
	c, ok := requireCourierActor(w, r)
	if !ok {
		return
	}
	card, sheba, err := db.GetCourierBank(r.Context(), dbPool(), c.Sub)
	if err != nil && !errors.Is(err, pgx.ErrNoRows) {
		writeErr(w, 500, "خواندن اطلاعات بانکی ناموفق بود")
		return
	}
	_, bal, _ := db.GetWallet(r.Context(), dbPool(), c.Sub)
	writeJSON(w, 200, map[string]any{"cardNumber": card, "sheba": sheba, "walletBalance": bal})
}

func AdminSetUserActive(w http.ResponseWriter, r *http.Request) {
	c, ok := requireAdmin(w, r)
	if !ok {
		return
	}
	id := chi.URLParam(r, "id")
	if err := adminUserActionErr(c.Sub, id, false); err != nil {
		writeErr(w, 400, err.Error())
		return
	}
	var body struct {
		Active *bool `json:"active"`
	}
	if err := json.NewDecoder(r.Body).Decode(&body); err != nil || body.Active == nil {
		writeErr(w, 400, "active required")
		return
	}
	if err := db.SetUserActive(r.Context(), dbPool(), id, *body.Active); err != nil {
		writeErr(w, 500, "update failed")
		return
	}
	writeJSON(w, 200, map[string]any{"ok": true, "active": *body.Active})
}

func AdminDeleteUser(w http.ResponseWriter, r *http.Request) {
	c, ok := requireAdmin(w, r)
	if !ok {
		return
	}
	id := chi.URLParam(r, "id")
	if err := adminUserActionErr(c.Sub, id, true); err != nil {
		writeErr(w, 400, err.Error())
		return
	}
	if err := db.SoftDeleteUser(r.Context(), dbPool(), id); err != nil {
		writeErr(w, 400, err.Error())
		return
	}
	writeJSON(w, 200, map[string]any{"ok": true})
}

func AdminResolveTicket(w http.ResponseWriter, r *http.Request) {
	c, ok := requireAdmin(w, r)
	if !ok {
		return
	}
	id := chi.URLParam(r, "id")
	kind, payload, userID, status, err := db.TicketKindPayload(r.Context(), dbPool(), id)
	if err != nil {
		writeErr(w, 404, "ticket not found")
		return
	}
	if status == "closed" {
		writeErr(w, 409, "این تیکت قبلاً بسته شده")
		return
	}
	switch kind {
	case "phone_change":
		var p struct {
			NewPhone string `json:"newPhone"`
		}
		_ = json.Unmarshal(payload, &p)
		phone := normalizeIRMobile(p.NewPhone)
		if phone == "" {
			writeErr(w, 400, "شماره جدید نامعتبر است")
			return
		}
		if err := db.SetUserPhone(r.Context(), dbPool(), userID, phone); err != nil {
			writeErr(w, 400, err.Error())
			return
		}
		_ = db.AddTicketMessage(r.Context(), dbPool(), id, c.Sub, "admin", "شماره موبایل به "+phone+" تغییر کرد.")
	case "payout":
		var p struct {
			Amount int `json:"amount"`
		}
		_ = json.Unmarshal(payload, &p)
		if p.Amount < 1000 {
			writeErr(w, 400, "مبلغ تسویه نامعتبر است")
			return
		}
		if err := db.DebitWalletOnce(r.Context(), dbPool(), userID, p.Amount, "تسویه حساب سفیر", "payout:"+id); err != nil {
			if errors.Is(err, db.ErrInsufficientWallet) {
				writeErr(w, 409, "موجودی کیف پول کافی نیست")
				return
			}
			writeErr(w, 500, "تسویه ثبت نشد")
			return
		}
		_ = db.AddTicketMessage(r.Context(), dbPool(), id, c.Sub, "admin", "تسویه انجام شد.")
	default:
		writeErr(w, 400, "این تیکت نیاز به اقدام ویژه ندارد")
		return
	}
	_ = db.UpdateTicketStatus(r.Context(), dbPool(), id, "closed")
	writeJSON(w, 200, map[string]any{"ok": true})
}

func settleDeliveredOrder(ctx context.Context, o *types.Order) {
	if o == nil || o.CourierID == nil {
		return
	}
	fare := o.QuotedPrice
	if o.FinalPrice != nil && *o.FinalPrice > 0 {
		fare = *o.FinalPrice
	}
	var rule *commissionInput
	if cr, err := db.GetActiveCommission(ctx, dbPool(), o.Tier); err == nil && cr != nil {
		rule = &commissionInput{Type: cr.CommissionType, Value: cr.CommissionValue}
		if o.CommissionRuleID == nil {
			id := cr.ID
			o.CommissionRuleID = &id
		}
	}
	defPct := 15
	if s, err := db.GetSetting(ctx, dbPool(), "default_commission_pct"); err == nil {
		if n := settingInt(map[string]string{"default_commission_pct": s}, "default_commission_pct", 15); n >= 0 {
			defPct = n
		}
	}
	split := splitFare(fare, rule, defPct)
	ruleID := ""
	if o.CommissionRuleID != nil {
		ruleID = *o.CommissionRuleID
	}
	if err := db.MarkOrderPayout(ctx, dbPool(), o.ID, ruleID, split.Commission, split.Payout); err != nil {
		log.Printf("mark payout: %v", err)
	}
	method := ""
	if o.PaymentMethod != nil {
		method = *o.PaymentMethod
	}
	switch kind, amount := courierWalletEffect(method, split.Commission, split.Payout); kind {
	case "debit":
		if err := db.DebitWalletDebt(ctx, dbPool(), *o.CourierID, amount, "کارمزد سفر نقدی "+o.OrderNumber, "fee:"+o.ID); err != nil {
			log.Printf("cash commission: %v", err)
		}
	case "credit":
		if err := db.CreditWalletOnce(ctx, dbPool(), *o.CourierID, amount, "درآمد سفر "+o.OrderNumber, "earn:"+o.ID); err != nil {
			log.Printf("credit courier: %v", err)
		}
	}
	if o.CourierID != nil {
		if n, err := db.CountCourierDelivered(ctx, dbPool(), *o.CourierID); err == nil && n == 1 {
			payFirstTripReferral(ctx, *o.CourierID, split.Commission)
		}
	}
	if n, err := db.CountCustomerDelivered(ctx, dbPool(), o.CustomerID); err == nil && n == 1 {
		payFirstTripReferral(ctx, o.CustomerID, split.Commission)
	}
}

func payFirstTripReferral(ctx context.Context, inviteeID string, commission int) {
	if inviteeID == "" || commission <= 0 {
		return
	}
	referrerID, err := db.ReferralClaimedBy(ctx, dbPool(), inviteeID)
	if err != nil || referrerID == "" {
		return
	}
	role := "customer"
	if u, uerr := db.GetUserByID(ctx, dbPool(), referrerID); uerr == nil && u != nil {
		role = u.Role
	}
	cfg := loadReferralSettings(ctx)
	if !cfg.Enabled {
		return
	}
	amt := referralShare(commission, referrerPct(cfg, role))
	if amt <= 0 {
		return
	}
	if err := db.CreditWalletOnce(ctx, dbPool(), referrerID, amt, "سهم معرف از کارمزد سفر اول", "ref:first-trip:"+inviteeID); err != nil {
		log.Printf("referral first trip: %v", err)
	}
}

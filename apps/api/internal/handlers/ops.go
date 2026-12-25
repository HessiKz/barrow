package handlers

import (
	"encoding/json"
	"errors"
	"log"
	"net/http"

	"github.com/barrow/api/internal/db"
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
	id, amount, err := db.CreatePayoutRequest(r.Context(), dbPool(), c.Sub, card, sheba)
	switch {
	case errors.Is(err, db.ErrPayoutOpen):
		writeErr(w, 409, "یک درخواست تسویه باز دارید")
	case errors.Is(err, db.ErrInsufficientWallet):
		writeErr(w, 400, "موجودی برای تسویه کافی نیست")
	case err != nil:
		log.Printf("payout ticket: %v", err)
		writeErr(w, 500, "ثبت درخواست تسویه ناموفق بود")
	default:
		writeJSON(w, 201, map[string]any{"id": id, "amount": amount})
	}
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
	_, bal, err := db.GetWallet(r.Context(), dbPool(), c.Sub)
	if err != nil {
		writeErr(w, 500, "کیف پول در دسترس نیست")
		return
	}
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
	kind, userID, err := db.ResolveTicket(r.Context(), dbPool(), id, c.Sub, normalizeIRMobile)
	switch {
	case errors.Is(err, pgx.ErrNoRows):
		writeErr(w, 404, "ticket not found")
		return
	case errors.Is(err, db.ErrTicketClosed):
		writeErr(w, 409, "این تیکت قبلاً بسته شده")
		return
	case errors.Is(err, db.ErrInsufficientWallet):
		writeErr(w, 409, "موجودی کیف پول کافی نیست")
		return
	case err != nil:
		log.Printf("resolve ticket %s: %v", id, err)
		writeErr(w, 400, "انجام درخواست تیکت ممکن نشد")
		return
	}
	title := map[string]string{"payout": "تسویه انجام شد", "refund": "وجه بازگردانده شد", "phone_change": "شماره موبایل تغییر کرد"}[kind]
	orderID, err := db.TicketOrderID(r.Context(), dbPool(), id)
	if err != nil {
		log.Printf("order of ticket %s: %v", id, err)
	}
	notifyTicket(r.Context(), userID, c.Sub, id, orderID, title, "درخواست شما در پشتیبانی انجام شد.")
	writeJSON(w, 200, map[string]any{"ok": true})
}

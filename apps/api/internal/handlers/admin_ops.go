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
	"unicode/utf8"

	"github.com/barrow/api/internal/db"
	"github.com/barrow/api/internal/types"
	"github.com/go-chi/chi/v5"
	"github.com/jackc/pgx/v5"
	"github.com/jackc/pgx/v5/pgxpool"
)

func AdminOverview(w http.ResponseWriter, r *http.Request) {
	if _, ok := requireAdmin(w, r); !ok {
		return
	}
	out, err := db.AdminOverviewStats(r.Context(), dbPool())
	if err != nil {
		log.Printf("admin overview: %v", err)
		writeErr(w, 500, "query failed")
		return
	}
	writeJSON(w, 200, out)
}

func AdminListOrders(w http.ResponseWriter, r *http.Request) {
	adminList(w, r, "orders", 80, db.ListAdminOrders)
}

func AdminGetOrder(w http.ResponseWriter, r *http.Request) {
	if _, ok := requireAdmin(w, r); !ok {
		return
	}
	o, err := db.GetAdminOrder(r.Context(), dbPool(), chi.URLParam(r, "id"))
	if err != nil {
		if errors.Is(err, pgx.ErrNoRows) {
			writeErr(w, 404, "order not found")
			return
		}
		log.Printf("admin order: %v", err)
		writeErr(w, 500, "query failed")
		return
	}
	writeJSON(w, 200, o)
}

func AdminListChats(w http.ResponseWriter, r *http.Request) {
	adminList(w, r, "chats", 80, db.ListAdminChats)
}

func AdminCancelOrder(w http.ResponseWriter, r *http.Request) {
	c, ok := requireAdmin(w, r)
	if !ok {
		return
	}
	var body struct {
		Reason string `json:"reason"`
	}
	_ = json.NewDecoder(r.Body).Decode(&body)
	reason := strings.TrimSpace(body.Reason)
	if reason == "" {
		reason = "لغو توسط ادمین"
	}
	if utf8.RuneCountInString(reason) > 500 {
		writeErr(w, 400, "دلیل لغو خیلی طولانی است")
		return
	}
	if !cancelOrder(w, r, c, chi.URLParam(r, "id"), reason) {
		return
	}
	writeJSON(w, 200, map[string]any{"ok": true})
}

func AdminListCouriers(w http.ResponseWriter, r *http.Request) {
	adminList(w, r, "couriers", 200, db.ListAdminCouriers)
}

func AdminGetCourier(w http.ResponseWriter, r *http.Request) {
	if _, ok := requireAdmin(w, r); !ok {
		return
	}
	c, err := db.GetAdminCourier(r.Context(), dbPool(), chi.URLParam(r, "id"))
	if err != nil {
		if errors.Is(err, pgx.ErrNoRows) {
			writeErr(w, 404, "courier not found")
			return
		}
		log.Printf("admin courier: %v", err)
		writeErr(w, 500, "query failed")
		return
	}
	writeJSON(w, 200, c)
}

func AdminListCustomers(w http.ResponseWriter, r *http.Request) {
	adminList(w, r, "customers", 200, db.ListAdminCustomers)
}

func AdminListUsers(w http.ResponseWriter, r *http.Request) {
	adminList(w, r, "users", 200, db.ListAdminUsers)
}

func AdminListPayments(w http.ResponseWriter, r *http.Request) {
	adminList(w, r, "payments", 150, db.ListAdminPayments)
}

func AdminListWallets(w http.ResponseWriter, r *http.Request) {
	adminList(w, r, "wallets", 500, db.ListAdminWallets)
}

func AdminWalletTxns(w http.ResponseWriter, r *http.Request) {
	userID := chi.URLParam(r, "id")
	adminList(w, r, "wallet txns", 80, func(ctx context.Context, pool *pgxpool.Pool, p db.ListParams) ([]types.Transaction, int, error) {
		return db.ListAdminWalletTxns(ctx, pool, userID, p)
	})
}

func AdminListDisputes(w http.ResponseWriter, r *http.Request) {
	adminList(w, r, "disputes", 200, db.ListAdminDisputes)
}

func AdminDecideDispute(w http.ResponseWriter, r *http.Request) {
	if _, ok := requireAdmin(w, r); !ok {
		return
	}
	writeErr(w, http.StatusForbidden, "اختلاف وزن را فرستنده و سفیر بین خود حل می‌کنند. پنل ادمین فقط برای پایش است.")
}

func AdminListTickets(w http.ResponseWriter, r *http.Request) {
	adminList(w, r, "tickets", 200, db.ListAdminTickets)
}

func AdminGetTicket(w http.ResponseWriter, r *http.Request) {
	if _, ok := requireAdmin(w, r); !ok {
		return
	}
	t, msgs, err := db.GetAdminTicket(r.Context(), dbPool(), chi.URLParam(r, "id"))
	if err != nil {
		if errors.Is(err, pgx.ErrNoRows) {
			writeErr(w, 404, "ticket not found")
			return
		}
		log.Printf("admin ticket: %v", err)
		writeErr(w, 500, "query failed")
		return
	}
	writeJSON(w, 200, map[string]any{"ticket": t, "messages": msgs})
}

const (
	ticketReplyTitle = "پاسخ پشتیبانی"
	ticketReplyBody  = "به تیکت شما پاسخ داده شد."
)

func AdminReplyTicket(w http.ResponseWriter, r *http.Request) {
	c, ok := requireAdmin(w, r)
	if !ok {
		return
	}
	var body struct {
		Message string `json:"message"`
	}
	if err := json.NewDecoder(r.Body).Decode(&body); err != nil || strings.TrimSpace(body.Message) == "" {
		writeErr(w, 400, "message required")
		return
	}
	id := chi.URLParam(r, "id")
	text := strings.TrimSpace(body.Message)
	if utf8.RuneCountInString(text) > maxTicketMessage {
		writeErr(w, 400, "متن پیام خیلی طولانی است")
		return
	}
	owner, err := db.PostTicketReply(r.Context(), dbPool(), id, c.Sub, true, text)
	switch {
	case errors.Is(err, pgx.ErrNoRows):
		writeErr(w, 404, "ticket not found")
		return
	case errors.Is(err, db.ErrTicketClosed):
		writeErr(w, 409, "این تیکت بسته شده است")
		return
	case err != nil:
		log.Printf("admin ticket reply: %v", err)
		writeErr(w, 500, "send failed")
		return
	}
	notifyTicket(r.Context(), owner, c.Sub, id, "", ticketReplyTitle, ticketReplyBody)
	writeJSON(w, 200, map[string]any{"ok": true})
}

func AdminTicketStatus(w http.ResponseWriter, r *http.Request) {
	c, ok := requireAdmin(w, r)
	if !ok {
		return
	}
	var body struct {
		Status string `json:"status"`
	}
	if err := json.NewDecoder(r.Body).Decode(&body); err != nil {
		writeErr(w, 400, "invalid request")
		return
	}
	if body.Status != "open" && body.Status != "answered" && body.Status != "closed" {
		writeErr(w, 400, "invalid status")
		return
	}
	id := chi.URLParam(r, "id")
	owner, previous, err := db.UpdateTicketStatus(r.Context(), dbPool(), id, body.Status)
	if errors.Is(err, pgx.ErrNoRows) {
		writeErr(w, 404, "ticket not found")
		return
	}
	if err != nil {
		writeErr(w, 500, "update failed")
		return
	}
	if body.Status == "closed" && previous != "closed" {
		notifyTicket(r.Context(), owner, c.Sub, id, "", "تیکت بسته شد", "تیکت شما در پشتیبانی بسته شد.")
	}
	writeJSON(w, 200, map[string]any{"ok": true})
}

func AdminListPricing(w http.ResponseWriter, r *http.Request) {
	if _, ok := requireAdmin(w, r); !ok {
		return
	}
	items, err := db.ListActivePricing(r.Context(), dbPool())
	if err != nil {
		log.Printf("admin pricing: %v", err)
		writeErr(w, 500, "query failed")
		return
	}
	writeJSON(w, 200, map[string]any{"items": items})
}

func AdminSavePricing(w http.ResponseWriter, r *http.Request) {
	c, ok := requireAdmin(w, r)
	if !ok {
		return
	}
	var body types.PricingRule
	if err := json.NewDecoder(r.Body).Decode(&body); err != nil {
		writeErr(w, 400, "invalid request")
		return
	}
	switch body.Tier {
	case "four_wheel", "hand_cart", "two_wheel", "on_foot":
	default:
		writeErr(w, 400, "invalid tier")
		return
	}
	if body.BaseFee <= 0 || body.PerKmRate < 0 || (body.MinFee != nil && *body.MinFee < 0) ||
		(body.WeightSurchargePerKg != nil && *body.WeightSurchargePerKg < 0) ||
		(body.WeightSurchargeThreshold != nil && *body.WeightSurchargeThreshold < 0) {
		writeErr(w, 400, "invalid fees")
		return
	}
	body.SetByAdminID = c.Sub
	if err := db.CreatePricingRule(r.Context(), dbPool(), &body); err != nil {
		log.Printf("admin save pricing: %v", err)
		writeErr(w, 500, "save failed")
		return
	}
	writeJSON(w, 200, map[string]any{"ok": true})
}

func AdminListCommissions(w http.ResponseWriter, r *http.Request) {
	if _, ok := requireAdmin(w, r); !ok {
		return
	}
	items, err := db.ListActiveCommissions(r.Context(), dbPool())
	if err != nil {
		log.Printf("admin commissions: %v", err)
		writeErr(w, 500, "query failed")
		return
	}
	writeJSON(w, 200, map[string]any{"items": items})
}

func AdminSaveCommission(w http.ResponseWriter, r *http.Request) {
	c, ok := requireAdmin(w, r)
	if !ok {
		return
	}
	var body types.CommissionRule
	if err := json.NewDecoder(r.Body).Decode(&body); err != nil {
		writeErr(w, 400, "invalid request")
		return
	}
	switch body.Tier {
	case "four_wheel", "hand_cart", "two_wheel", "on_foot":
	default:
		writeErr(w, 400, "invalid tier")
		return
	}
	if body.CommissionType != "percentage" && body.CommissionType != "flat" {
		body.CommissionType = "percentage"
	}
	if body.CommissionValue < 0 || (body.CommissionType == "percentage" && body.CommissionValue > 100) {
		writeErr(w, 400, "invalid value")
		return
	}
	body.SetByAdminID = c.Sub
	if err := db.CreateCommissionRule(r.Context(), dbPool(), &body); err != nil {
		log.Printf("admin save commission: %v", err)
		writeErr(w, 500, "save failed")
		return
	}
	writeJSON(w, 200, map[string]any{"ok": true})
}

func AdminListNotifications(w http.ResponseWriter, r *http.Request) {
	adminList(w, r, "notifications", 80, db.ListAdminNotifications)
}

func AdminSendNotification(w http.ResponseWriter, r *http.Request) {
	c, ok := requireAdmin(w, r)
	if !ok {
		return
	}
	var body struct {
		Category string `json:"category"`
		Audience string `json:"audience"`
		Title    string `json:"title"`
		Message  string `json:"message"`
	}
	if err := json.NewDecoder(r.Body).Decode(&body); err != nil {
		writeErr(w, 400, "invalid request")
		return
	}
	if body.Category != "operational" && body.Category != "promotional" {
		body.Category = "operational"
	}
	if body.Audience != "customers" && body.Audience != "couriers" && body.Audience != "all" {
		body.Audience = "all"
	}
	if strings.TrimSpace(body.Title) == "" || strings.TrimSpace(body.Message) == "" ||
		utf8.RuneCountInString(body.Title) > 200 || utf8.RuneCountInString(body.Message) > 2000 {
		writeErr(w, 400, "title and message required")
		return
	}
	if err := db.BroadcastNotification(r.Context(), dbPool(), body.Category, body.Audience, strings.TrimSpace(body.Title), strings.TrimSpace(body.Message), c.Sub); err != nil {
		log.Printf("admin notify: %v", err)
		writeErr(w, 500, "send failed")
		return
	}
	pushBroadcast(notice{Title: strings.TrimSpace(body.Title), Body: strings.TrimSpace(body.Message), URL: "/"}, body.Audience)
	writeJSON(w, 200, map[string]any{"ok": true})
}

func AdminListTerms(w http.ResponseWriter, r *http.Request) {
	if _, ok := requireAdmin(w, r); !ok {
		return
	}
	items, err := db.ListTermsVersions(r.Context(), dbPool())
	if err != nil {
		log.Printf("admin terms: %v", err)
		writeErr(w, 500, "query failed")
		return
	}
	writeJSON(w, 200, map[string]any{"items": items})
}

func AdminPublishTerms(w http.ResponseWriter, r *http.Request) {
	c, ok := requireAdmin(w, r)
	if !ok {
		return
	}
	var body struct {
		Role    string `json:"role"`
		Version string `json:"version"`
		Content string `json:"content"`
	}
	if err := json.NewDecoder(r.Body).Decode(&body); err != nil {
		writeErr(w, 400, "invalid request")
		return
	}
	if body.Role != "customer" && body.Role != "courier" {
		writeErr(w, 400, "invalid role")
		return
	}
	if strings.TrimSpace(body.Version) == "" || strings.TrimSpace(body.Content) == "" {
		writeErr(w, 400, "version and content required")
		return
	}
	if err := db.PublishTermsVersion(r.Context(), dbPool(), body.Role, strings.TrimSpace(body.Version), strings.TrimSpace(body.Content), c.Sub); err != nil {
		log.Printf("admin terms publish: %v", err)
		writeErr(w, 500, "publish failed")
		return
	}
	writeJSON(w, 200, map[string]any{"ok": true})
}

func AdminGetSettings(w http.ResponseWriter, r *http.Request) {
	if _, ok := requireAdmin(w, r); !ok {
		return
	}
	items, err := db.GetSettings(r.Context(), dbPool())
	if err != nil {
		log.Printf("admin settings: %v", err)
		writeErr(w, 500, "query failed")
		return
	}
	writeJSON(w, 200, items)
}

func AdminSaveSettings(w http.ResponseWriter, r *http.Request) {
	if _, ok := requireAdmin(w, r); !ok {
		return
	}
	var body map[string]string
	if err := json.NewDecoder(r.Body).Decode(&body); err != nil {
		writeErr(w, 400, "invalid request")
		return
	}
	allowed := map[string]bool{
		"max_order_distance_km":          true,
		"max_courier_wait_min":           true,
		"max_kyc_retries":                true,
		"default_commission_pct":         true,
		"maintenance_mode":               true,
		"referral_enabled":               true,
		"referral_customer_referrer_pct": true,
		"referral_courier_referrer_pct":  true,
		"support_phone":                  true,
		"support_hours":                  true,
	}
	// Check everything before saving anything.
	for k, v := range body {
		if !allowed[k] {
			delete(body, k)
			continue
		}
		v = strings.TrimSpace(v)
		if k == "support_phone" {
			v = normalizeSupportPhone(v)
		}
		// Numbers are stored with Latin digits, however they were typed.
		if n, err := parseSetting(v); err == nil && k != "support_phone" && k != "support_hours" {
			v = strconv.Itoa(n)
		}
		if !validSetting(k, v) {
			writeJSON(w, 400, map[string]string{"error": "مقدار تنظیم نامعتبر است", "field": k})
			return
		}
		body[k] = v
	}
	for k, v := range body {
		if err := db.SetSetting(r.Context(), dbPool(), k, v); err != nil {
			log.Printf("admin settings save: %v", err)
			writeErr(w, 500, "save failed")
			return
		}
	}
	writeJSON(w, 200, map[string]any{"ok": true})
}

func validSetting(key, value string) bool {
	switch key {
	case "support_phone":
		return value == "" || supportPhoneRE.MatchString(value)
	case "support_hours":
		return utf8.RuneCountInString(value) <= 100 && !strings.ContainsFunc(value, unicode.IsControl)
	}
	if key == "maintenance_mode" || key == "referral_enabled" {
		return value == "true" || value == "false"
	}
	n, err := strconv.Atoi(value)
	if err != nil || n < 0 || n > 100000 {
		return false
	}
	return !strings.HasSuffix(key, "_pct") || n <= 100
}

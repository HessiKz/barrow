package handlers

import (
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
	if _, ok := requireAdmin(w, r); !ok {
		return
	}
	q := r.URL.Query()
	items, err := db.ListAdminOrders(r.Context(), dbPool(), strings.TrimSpace(q.Get("q")), q.Get("status"), q.Get("tier"), 80)
	if err != nil {
		log.Printf("admin orders: %v", err)
		writeErr(w, 500, "query failed")
		return
	}
	writeJSON(w, 200, map[string]any{"items": items})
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
	if _, ok := requireAdmin(w, r); !ok {
		return
	}
	items, err := db.ListAdminChats(r.Context(), dbPool())
	if err != nil {
		log.Printf("admin chats: %v", err)
		writeErr(w, 500, "query failed")
		return
	}
	writeJSON(w, 200, map[string]any{"items": items})
}

func AdminCancelOrder(w http.ResponseWriter, r *http.Request) {
	if _, ok := requireAdmin(w, r); !ok {
		return
	}
	var body struct {
		Reason string `json:"reason"`
	}
	_ = json.NewDecoder(r.Body).Decode(&body)
	if body.Reason == "" {
		body.Reason = "لغو توسط ادمین"
	}
	if err := db.AdminCancelOrder(r.Context(), dbPool(), chi.URLParam(r, "id"), body.Reason); err != nil {
		if errors.Is(err, pgx.ErrNoRows) {
			writeErr(w, 409, "این سفارش دیگر قابل لغو نیست")
			return
		}
		log.Printf("admin cancel: %v", err)
		writeErr(w, 500, "update failed")
		return
	}
	writeJSON(w, 200, map[string]any{"ok": true})
}

func AdminListCouriers(w http.ResponseWriter, r *http.Request) {
	if _, ok := requireAdmin(w, r); !ok {
		return
	}
	q := r.URL.Query()
	items, err := db.ListAdminCouriers(r.Context(), dbPool(), strings.TrimSpace(q.Get("q")), q.Get("online"), q.Get("tier"))
	if err != nil {
		log.Printf("admin couriers: %v", err)
		writeErr(w, 500, "query failed")
		return
	}
	writeJSON(w, 200, map[string]any{"items": items})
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
	if _, ok := requireAdmin(w, r); !ok {
		return
	}
	items, err := db.ListAdminCustomers(r.Context(), dbPool(), strings.TrimSpace(r.URL.Query().Get("q")))
	if err != nil {
		log.Printf("admin customers: %v", err)
		writeErr(w, 500, "query failed")
		return
	}
	writeJSON(w, 200, map[string]any{"items": items})
}

func AdminListUsers(w http.ResponseWriter, r *http.Request) {
	if _, ok := requireAdmin(w, r); !ok {
		return
	}
	items, err := db.ListAdminUsers(r.Context(), dbPool(), r.URL.Query().Get("role"))
	if err != nil {
		log.Printf("admin users: %v", err)
		writeErr(w, 500, "query failed")
		return
	}
	writeJSON(w, 200, map[string]any{"items": items})
}

func AdminListPayments(w http.ResponseWriter, r *http.Request) {
	if _, ok := requireAdmin(w, r); !ok {
		return
	}
	items, err := db.ListAdminPayments(r.Context(), dbPool())
	if err != nil {
		log.Printf("admin payments: %v", err)
		writeErr(w, 500, "query failed")
		return
	}
	writeJSON(w, 200, map[string]any{"items": items})
}

func AdminListWallets(w http.ResponseWriter, r *http.Request) {
	if _, ok := requireAdmin(w, r); !ok {
		return
	}
	items, err := db.ListAdminWallets(r.Context(), dbPool())
	if err != nil {
		log.Printf("admin wallets: %v", err)
		writeErr(w, 500, "query failed")
		return
	}
	writeJSON(w, 200, map[string]any{"items": items})
}

func AdminWalletTxns(w http.ResponseWriter, r *http.Request) {
	if _, ok := requireAdmin(w, r); !ok {
		return
	}
	items, err := db.ListAdminWalletTxns(r.Context(), dbPool(), chi.URLParam(r, "id"))
	if err != nil {
		log.Printf("admin wallet txns: %v", err)
		writeErr(w, 500, "query failed")
		return
	}
	writeJSON(w, 200, map[string]any{"items": items})
}

func AdminListDisputes(w http.ResponseWriter, r *http.Request) {
	if _, ok := requireAdmin(w, r); !ok {
		return
	}
	items, err := db.ListAdminDisputes(r.Context(), dbPool())
	if err != nil {
		log.Printf("admin disputes: %v", err)
		writeErr(w, 500, "query failed")
		return
	}
	writeJSON(w, 200, map[string]any{"items": items})
}

func AdminDecideDispute(w http.ResponseWriter, r *http.Request) {
	if _, ok := requireAdmin(w, r); !ok {
		return
	}
	var body struct {
		Decision string `json:"decision"`
	}
	if err := json.NewDecoder(r.Body).Decode(&body); err != nil {
		writeErr(w, 400, "invalid request")
		return
	}
	if body.Decision != "accepted" && body.Decision != "rejected" {
		writeErr(w, 400, "invalid decision")
		return
	}
	if err := db.AdminResolveDispute(r.Context(), dbPool(), chi.URLParam(r, "id"), body.Decision); err != nil {
		if errors.Is(err, pgx.ErrNoRows) {
			writeErr(w, 409, "این اختلاف دیگر قابل بررسی نیست")
			return
		}
		log.Printf("admin dispute: %v", err)
		writeErr(w, 500, "update failed")
		return
	}
	writeJSON(w, 200, map[string]any{"ok": true})
}

func AdminListTickets(w http.ResponseWriter, r *http.Request) {
	if _, ok := requireAdmin(w, r); !ok {
		return
	}
	items, err := db.ListAdminTickets(r.Context(), dbPool(), r.URL.Query().Get("status"))
	if err != nil {
		log.Printf("admin tickets: %v", err)
		writeErr(w, 500, "query failed")
		return
	}
	writeJSON(w, 200, map[string]any{"items": items})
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
	if err := db.AddTicketMessage(r.Context(), dbPool(), id, c.Sub, "admin", strings.TrimSpace(body.Message)); err != nil {
		log.Printf("admin ticket reply: %v", err)
		writeErr(w, 500, "send failed")
		return
	}
	_ = db.UpdateTicketStatus(r.Context(), dbPool(), id, "answered")
	writeJSON(w, 200, map[string]any{"ok": true})
}

func AdminTicketStatus(w http.ResponseWriter, r *http.Request) {
	if _, ok := requireAdmin(w, r); !ok {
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
	if err := db.UpdateTicketStatus(r.Context(), dbPool(), chi.URLParam(r, "id"), body.Status); err != nil {
		writeErr(w, 500, "update failed")
		return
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
	if body.BaseFee <= 0 || body.PerKmRate < 0 {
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
	if body.CommissionValue < 0 {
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
	if _, ok := requireAdmin(w, r); !ok {
		return
	}
	items, err := db.ListAdminNotifications(r.Context(), dbPool())
	if err != nil {
		log.Printf("admin notifications: %v", err)
		writeErr(w, 500, "query failed")
		return
	}
	writeJSON(w, 200, map[string]any{"items": items})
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
	if strings.TrimSpace(body.Title) == "" || strings.TrimSpace(body.Message) == "" {
		writeErr(w, 400, "title and message required")
		return
	}
	if err := db.BroadcastNotification(r.Context(), dbPool(), body.Category, body.Audience, strings.TrimSpace(body.Title), strings.TrimSpace(body.Message), c.Sub); err != nil {
		log.Printf("admin notify: %v", err)
		writeErr(w, 500, "send failed")
		return
	}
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
		"max_order_distance_km":  true,
		"max_courier_wait_min":   true,
		"max_kyc_retries":        true,
		"default_commission_pct": true,
		"maintenance_mode":       true,
	}
	for k, v := range body {
		if !allowed[k] {
			continue
		}
		if err := db.SetSetting(r.Context(), dbPool(), k, strings.TrimSpace(v)); err != nil {
			log.Printf("admin settings save: %v", err)
			writeErr(w, 500, "save failed")
			return
		}
	}
	writeJSON(w, 200, map[string]any{"ok": true})
}

package handlers

import (
	"context"
	"encoding/json"
	"net/http"
	"strings"

	"github.com/barrow/api/internal/db"
	"github.com/go-chi/chi/v5"
)

func GetWallet(w http.ResponseWriter, r *http.Request) {
	c, ok := requireAuth(w, r)
	if !ok {
		return
	}
	walletID, balance, err := db.GetWallet(context.Background(), dbPool(), c.Sub)
	if err != nil {
		writeErr(w, 500, "wallet error")
		return
	}
	writeJSON(w, 200, map[string]any{"walletId": walletID, "balance": balance})
}

func ListTransactions(w http.ResponseWriter, r *http.Request) {
	c, ok := requireAuth(w, r)
	if !ok {
		return
	}
	walletID, _, err := db.GetWallet(context.Background(), dbPool(), c.Sub)
	if err != nil {
		writeErr(w, 500, "wallet error")
		return
	}
	txns, err := db.ListTransactions(context.Background(), dbPool(), walletID, 50)
	if err != nil {
		writeErr(w, 500, "query failed")
		return
	}
	writeJSON(w, 200, txns)
}

func ListNotifications(w http.ResponseWriter, r *http.Request) {
	c, ok := requireAuth(w, r)
	if !ok {
		return
	}
	rows, err := dbPool().Query(context.Background(),
		`SELECT n.id, n.category, n.title, n.message, n.sent_at, un.is_read
		 FROM user_notifications un JOIN notifications n ON n.id=un.notification_id
		 WHERE un.user_id=$1 ORDER BY n.sent_at DESC LIMIT 50`, c.Sub)
	if err != nil {
		writeErr(w, 500, "query failed")
		return
	}
	defer rows.Close()
	out := []map[string]any{}
	for rows.Next() {
		var id, category, title, message string
		var createdAt string
		var isRead bool
		if err := rows.Scan(&id, &category, &title, &message, &createdAt, &isRead); err != nil {
			break
		}
		out = append(out, map[string]any{
			"id": id, "category": category, "title": title, "message": message,
			"createdAt": createdAt, "isRead": isRead,
		})
	}
	writeJSON(w, 200, out)
}

func ListTickets(w http.ResponseWriter, r *http.Request) {
	c, ok := requireAuth(w, r)
	if !ok {
		return
	}
	rows, err := dbPool().Query(context.Background(),
		`SELECT id, subject, status, created_at FROM support_tickets WHERE user_id=$1 ORDER BY created_at DESC`, c.Sub)
	if err != nil {
		writeErr(w, 500, "query failed")
		return
	}
	defer rows.Close()
	out := []map[string]any{}
	for rows.Next() {
		var id, subject, status, createdAt string
		if err := rows.Scan(&id, &subject, &status, &createdAt); err != nil {
			break
		}
		out = append(out, map[string]any{"id": id, "subject": subject, "status": status, "createdAt": createdAt})
	}
	writeJSON(w, 200, out)
}

func CreateTicket(w http.ResponseWriter, r *http.Request) {
	c, ok := requireAuth(w, r)
	if !ok {
		return
	}
	var body struct {
		Subject  string          `json:"subject"`
		Title    string          `json:"title"`
		Message  string          `json:"message"`
		Kind     string          `json:"kind"`
		NewPhone string          `json:"newPhone"`
		Payload  json.RawMessage `json:"payload"`
	}
	if err := json.NewDecoder(r.Body).Decode(&body); err != nil {
		writeErr(w, 400, "invalid request")
		return
	}
	subject := strings.TrimSpace(body.Subject)
	if t := strings.TrimSpace(body.Title); t != "" {
		subject = t
	}
	kind := strings.TrimSpace(body.Kind)
	if kind == "" {
		kind = "support"
	}
	msg := strings.TrimSpace(body.Message)
	var payload []byte
	if kind == "phone_change" {
		phone := normalizeIRMobile(body.NewPhone)
		if phone == "" {
			writeErr(w, 400, "شماره موبایل جدید معتبر نیست")
			return
		}
		if phone == c.Phone {
			writeErr(w, 400, "شماره جدید با شماره فعلی یکی است")
			return
		}
		subject = "تغییر شماره موبایل"
		payload, _ = json.Marshal(map[string]string{"newPhone": phone, "oldPhone": c.Phone})
		if msg == "" {
			msg = "درخواست تغییر شماره از " + c.Phone + " به " + phone
		}
	}
	if subject == "" || msg == "" {
		writeErr(w, 400, "موضوع و متن تیکت لازم است")
		return
	}
	if len(body.Payload) > 0 && kind != "phone_change" {
		payload = body.Payload
	}
	id, err := db.CreateTicketKind(context.Background(), dbPool(), c.Sub, subject, msg, kind, payload)
	if err != nil {
		writeErr(w, 500, "create failed")
		return
	}
	writeJSON(w, 201, map[string]string{"id": id})
}

func TicketMessages(w http.ResponseWriter, r *http.Request) {
	c, ok := requireAuth(w, r)
	if !ok {
		return
	}
	id := chi.URLParam(r, "id")
	if r.Method == http.MethodPost {
		var body struct {
			Message string `json:"message"`
		}
		if err := json.NewDecoder(r.Body).Decode(&body); err != nil {
			writeErr(w, 400, "invalid request")
			return
		}
		if err := db.AddTicketMessage(context.Background(), dbPool(), id, c.Sub, "user", body.Message); err != nil {
			writeErr(w, 500, "send failed")
			return
		}
		writeJSON(w, 200, map[string]string{"ok": "true"})
		return
	}
	rows, err := dbPool().Query(context.Background(),
		`SELECT id, sender_role, message, created_at FROM ticket_messages WHERE ticket_id=$1 ORDER BY created_at`, id)
	if err != nil {
		writeErr(w, 500, "query failed")
		return
	}
	defer rows.Close()
	out := []map[string]any{}
	for rows.Next() {
		var id, role, message, createdAt string
		if err := rows.Scan(&id, &role, &message, &createdAt); err != nil {
			break
		}
		out = append(out, map[string]any{"id": id, "role": role, "message": message, "createdAt": createdAt})
	}
	writeJSON(w, 200, out)
}

func GetProfile(w http.ResponseWriter, r *http.Request) {
	c, ok := requireAuth(w, r)
	if !ok {
		return
	}
	u, err := db.GetUserByID(context.Background(), dbPool(), c.Sub)
	if err != nil {
		writeErr(w, 404, "user not found")
		return
	}
	hasPassword, _ := db.UserHasPassword(context.Background(), dbPool(), c.Sub)
	out := map[string]any{
		"id":          u.ID,
		"phone":       u.Phone,
		"role":        u.Role,
		"fullName":    u.FullName,
		"hasPassword": hasPassword,
	}
	if realSelfie(u.AvatarURL) || userPhotoURL(r, c.Sub) != "" {
		out["avatarUrl"] = "/api/auth/avatar"
		out["hasAvatar"] = true
	}
	out["isAdmin"] = u.Role == "admin"
	if u.Role == "courier" || c.Role == "courier" || u.Role == "admin" {
		if p, perr := db.GetCourierProfile(context.Background(), dbPool(), c.Sub); perr == nil {
			out["courier"] = map[string]any{
				"kycStatus":           p.KycStatus,
				"tier":                p.Tier,
				"rejectionReason":     p.RejectionReason,
				"hasDocuments":        db.CourierDocsComplete(p),
				"selfiePhotoUrl":      p.SelfiePhotoURL,
				"vehiclePhotoUrl":     p.VehiclePhotoURL,
				"vehicleNotes":        p.VehicleNotes,
				"isOnline":            p.IsOnline,
				"canAccept":           canAcceptOrders(u.Role, p.KycStatus),
				"nationalIdNumber":    p.NationalIDNumber,
				"foreignNationalCode": p.ForeignNationalCode,
			}
		} else {
			out["courier"] = nil
		}
	}
	writeJSON(w, 200, out)
}

func UpdateProfile(w http.ResponseWriter, r *http.Request) {
	c, ok := requireAuth(w, r)
	if !ok {
		return
	}
	var body struct {
		FullName string `json:"fullName"`
	}
	if err := json.NewDecoder(r.Body).Decode(&body); err != nil {
		writeErr(w, 400, "invalid request")
		return
	}
	existing, err := db.GetUserByID(context.Background(), dbPool(), c.Sub)
	if err != nil {
		writeErr(w, 404, "user not found")
		return
	}
	existing.FullName = &body.FullName
	if err := db.UpdateUser(context.Background(), dbPool(), existing); err != nil {
		writeErr(w, 500, "update failed")
		return
	}
	writeJSON(w, 200, map[string]string{"ok": "true"})
}

func GetTerms(w http.ResponseWriter, r *http.Request) {
	role := r.URL.Query().Get("role")
	if role == "" {
		role = "customer"
	}
	t, err := db.GetPublishedTerms(context.Background(), dbPool(), role)
	if err != nil {
		writeErr(w, 404, "no published terms")
		return
	}
	writeJSON(w, 200, t)
}

func AcceptTerms(w http.ResponseWriter, r *http.Request) {
	c, ok := requireAuth(w, r)
	if !ok {
		return
	}
	var body struct {
		VersionID string `json:"versionId"`
	}
	if err := json.NewDecoder(r.Body).Decode(&body); err != nil {
		writeErr(w, 400, "invalid request")
		return
	}
	if err := db.AcceptTerms(context.Background(), dbPool(), c.Sub, body.VersionID, r.RemoteAddr); err != nil {
		writeErr(w, 500, "accept failed")
		return
	}
	writeJSON(w, 200, map[string]string{"ok": "true"})
}

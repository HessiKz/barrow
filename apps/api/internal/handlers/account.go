package handlers

import (
	"encoding/json"
	"errors"
	"log"
	"net"
	"net/http"
	"strings"
	"time"
	"unicode/utf8"

	"github.com/barrow/api/internal/db"
	"github.com/barrow/api/internal/types"
	"github.com/go-chi/chi/v5"
	"github.com/jackc/pgx/v5"
)

func GetWallet(w http.ResponseWriter, r *http.Request) {
	c, ok := requireAuth(w, r)
	if !ok {
		return
	}
	walletID, balance, err := db.GetWallet(r.Context(), dbPool(), c.Sub)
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
	walletID, _, err := db.GetWallet(r.Context(), dbPool(), c.Sub)
	if err != nil {
		writeErr(w, 500, "wallet error")
		return
	}
	txns, err := db.ListTransactions(r.Context(), dbPool(), walletID, 50)
	if err != nil {
		writeErr(w, 500, "query failed")
		return
	}
	writeJSON(w, 200, txns)
}

func ListTickets(w http.ResponseWriter, r *http.Request) {
	c, ok := requireAuth(w, r)
	if !ok {
		return
	}
	rows, err := dbPool().Query(r.Context(),
		`SELECT id, subject, status::text, created_at, COALESCE(kind, 'support') FROM support_tickets WHERE user_id=$1 ORDER BY created_at DESC LIMIT 100`, c.Sub)
	if err != nil {
		writeErr(w, 500, "query failed")
		return
	}
	defer rows.Close()
	out := []map[string]any{}
	for rows.Next() {
		var id, subject, status, kind string
		var createdAt time.Time
		if err := rows.Scan(&id, &subject, &status, &createdAt, &kind); err != nil {
			log.Printf("list tickets: %v", err)
			writeErr(w, 500, "query failed")
			return
		}
		out = append(out, map[string]any{"id": id, "subject": subject, "status": status, "createdAt": createdAt, "kind": kind})
	}
	if rows.Err() != nil {
		writeErr(w, 500, "query failed")
		return
	}
	writeJSON(w, 200, out)
}

const (
	maxTicketSubject = 200
	maxTicketMessage = 2000
)

// CreateTicket opens a support or phone-change ticket. Other kinds move money
// and are created only by the server.
func CreateTicket(w http.ResponseWriter, r *http.Request) {
	c, ok := requireAuth(w, r)
	if !ok {
		return
	}
	var body struct {
		Subject  string `json:"subject"`
		Title    string `json:"title"`
		Message  string `json:"message"`
		Kind     string `json:"kind"`
		NewPhone string `json:"newPhone"`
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
	if kind != "support" && kind != "phone_change" {
		writeErr(w, 400, "نوع تیکت نامعتبر است")
		return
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
	if utf8.RuneCountInString(subject) > maxTicketSubject || utf8.RuneCountInString(msg) > maxTicketMessage {
		writeErr(w, 400, "متن تیکت بیش از حد طولانی است")
		return
	}
	var open int
	if err := dbPool().QueryRow(r.Context(), `SELECT count(*) FROM support_tickets WHERE user_id=$1 AND status<>'closed'`, c.Sub).Scan(&open); err != nil {
		writeErr(w, 500, "create failed")
		return
	}
	if open >= 10 {
		writeErr(w, 429, "تعداد تیکت‌های باز شما زیاد است")
		return
	}
	id, err := db.CreateTicketKind(r.Context(), dbPool(), c.Sub, subject, msg, kind, payload)
	if err != nil {
		log.Printf("create ticket: %v", err)
		writeErr(w, 500, "create failed")
		return
	}
	writeJSON(w, 201, map[string]string{"id": id})
}

// TicketMessages serves a ticket's thread to its owner or an admin.
func TicketMessages(w http.ResponseWriter, r *http.Request) {
	c, ok := requireAuth(w, r)
	if !ok {
		return
	}
	id := chi.URLParam(r, "id")
	var owner string
	err := dbPool().QueryRow(r.Context(), `SELECT user_id::text FROM support_tickets WHERE id::text=$1`, id).Scan(&owner)
	if errors.Is(err, pgx.ErrNoRows) || (err == nil && owner != c.Sub && c.Role != "admin") {
		writeErr(w, 404, "ticket not found")
		return
	}
	if err != nil {
		writeErr(w, 500, "query failed")
		return
	}
	if r.Method == http.MethodPost {
		var body struct {
			Message string `json:"message"`
		}
		if err := json.NewDecoder(r.Body).Decode(&body); err != nil {
			writeErr(w, 400, "invalid request")
			return
		}
		text := strings.TrimSpace(body.Message)
		if text == "" || utf8.RuneCountInString(text) > maxTicketMessage {
			writeErr(w, 400, "متن پیام نامعتبر است")
			return
		}
		owner, err := db.PostTicketReply(r.Context(), dbPool(), id, c.Sub, c.Role == "admin", text)
		if errors.Is(err, db.ErrTicketClosed) {
			writeErr(w, 409, "این تیکت بسته شده است")
			return
		}
		if err != nil {
			log.Printf("ticket reply: %v", err)
			writeErr(w, 500, "send failed")
			return
		}
		// An admin answering someone else's ticket through this route.
		if c.Role == "admin" {
			notifyTicket(r.Context(), owner, c.Sub, id, "", ticketReplyTitle, ticketReplyBody)
		}
		writeJSON(w, 200, map[string]string{"ok": "true"})
		return
	}
	rows, err := dbPool().Query(r.Context(),
		`SELECT id, sender_role, message, created_at FROM ticket_messages WHERE ticket_id=$1 ORDER BY created_at LIMIT 500`, id)
	if err != nil {
		writeErr(w, 500, "query failed")
		return
	}
	defer rows.Close()
	out := []map[string]any{}
	for rows.Next() {
		var mid, role, message string
		var createdAt time.Time
		if err := rows.Scan(&mid, &role, &message, &createdAt); err != nil {
			log.Printf("ticket messages: %v", err)
			writeErr(w, 500, "query failed")
			return
		}
		out = append(out, map[string]any{"id": mid, "role": role, "message": message, "createdAt": createdAt})
	}
	if rows.Err() != nil {
		writeErr(w, 500, "query failed")
		return
	}
	writeJSON(w, 200, out)
}

func GetProfile(w http.ResponseWriter, r *http.Request) {
	c, ok := requireAuth(w, r)
	if !ok {
		return
	}
	u, err := db.GetUserByID(r.Context(), dbPool(), c.Sub)
	if err != nil {
		writeErr(w, 404, "user not found")
		return
	}
	hasPassword, _ := db.UserHasPassword(r.Context(), dbPool(), c.Sub)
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
	pending, err := db.TermsPending(r.Context(), dbPool(), c.Sub, u.Role)
	if err != nil {
		log.Printf("terms pending: %v", err)
	}
	out["termsPending"] = pending
	if u.Role == "courier" || c.Role == "courier" || u.Role == "admin" {
		if p, perr := db.GetCourierProfile(r.Context(), dbPool(), c.Sub); perr == nil {
			out["courier"] = map[string]any{
				"kycStatus":           p.KycStatus,
				"tier":                p.Tier,
				"rejectionReason":     p.RejectionReason,
				"hasDocuments":        db.CourierDocsComplete(p),
				"submitted":           db.Submitted(p),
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
	existing, err := db.GetUserByID(r.Context(), dbPool(), c.Sub)
	if err != nil {
		writeErr(w, 404, "user not found")
		return
	}
	name := strings.TrimSpace(body.FullName)
	if n := utf8.RuneCountInString(name); n < 2 || n > 100 {
		writeErr(w, 400, "نام باید بین ۲ تا ۱۰۰ حرف باشد")
		return
	}
	existing.FullName = &name
	if err := db.UpdateUser(r.Context(), dbPool(), existing); err != nil {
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
	t, err := db.GetPublishedTerms(r.Context(), dbPool(), role)
	if err != nil {
		writeErr(w, 404, "no published terms")
		return
	}
	t.CreatedBy = "" // which admin wrote it is not public
	c := optionalUser(r)
	if c == nil {
		writeJSON(w, 200, t)
		return
	}
	a, err := db.UserTermsAcceptance(r.Context(), dbPool(), c.Sub, t.ID, role)
	if err != nil {
		log.Printf("terms acceptance: %v", err)
		writeErr(w, 500, "query failed")
		return
	}
	writeJSON(w, 200, struct {
		*types.TermsVersion
		Accepted        bool       `json:"accepted"`
		AcceptedAt      *time.Time `json:"acceptedAt"`
		AcceptedVersion *string    `json:"acceptedVersion"`
	}{t, a.At != nil, a.At, a.LatestVersion})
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
	if err := db.AcceptTerms(r.Context(), dbPool(), c.Sub, body.VersionID, requestIP(r)); err != nil {
		writeErr(w, 500, "accept failed")
		return
	}
	writeJSON(w, 200, map[string]string{"ok": "true"})
}

// requestIP is a bare address suitable for an INET column.
func requestIP(r *http.Request) string {
	if ip := clientIP(r); ip != "" {
		return ip
	}
	host, _, err := net.SplitHostPort(r.RemoteAddr)
	if err != nil {
		return "127.0.0.1"
	}
	return host
}

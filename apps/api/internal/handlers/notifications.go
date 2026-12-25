package handlers

import (
	"context"
	"errors"
	"log"
	"net/http"

	"github.com/barrow/api/internal/db"
	"github.com/go-chi/chi/v5"
	"github.com/jackc/pgx/v5"
)

// ListNotifications keeps returning a bare array unless a page is asked for.
func ListNotifications(w http.ResponseWriter, r *http.Request) {
	c, ok := requireAuth(w, r)
	if !ok {
		return
	}
	p, page, ok := listParams(w, r, 50)
	if !ok {
		return
	}
	items, err := db.ListUserNotifications(r.Context(), dbPool(), c.Sub, p.Limit, p.Offset)
	if err != nil {
		notificationsFailed(w, err)
		return
	}
	if q := r.URL.Query(); q.Get("page") == "" && q.Get("pageSize") == "" {
		writeJSON(w, 200, items)
		return
	}
	total, unread, err := db.CountUserNotifications(r.Context(), dbPool(), c.Sub)
	if err != nil {
		notificationsFailed(w, err)
		return
	}
	writeJSON(w, 200, map[string]any{"items": items, "total": total, "unread": unread, "page": page, "pageSize": p.Limit})
}

func notificationsFailed(w http.ResponseWriter, err error) {
	log.Printf("notifications: %v", err)
	writeErr(w, 500, "query failed")
}

func UnreadNotifications(w http.ResponseWriter, r *http.Request) {
	c, ok := requireAuth(w, r)
	if !ok {
		return
	}
	_, unread, err := db.CountUserNotifications(r.Context(), dbPool(), c.Sub)
	if err != nil {
		notificationsFailed(w, err)
		return
	}
	writeJSON(w, 200, map[string]int{"unread": unread})
}

func ReadNotification(w http.ResponseWriter, r *http.Request) {
	c, ok := requireAuth(w, r)
	if !ok {
		return
	}
	err := db.MarkNotificationRead(r.Context(), dbPool(), c.Sub, chi.URLParam(r, "id"))
	if errors.Is(err, pgx.ErrNoRows) {
		writeErr(w, 404, "اعلان پیدا نشد")
		return
	}
	if err != nil {
		notificationsFailed(w, err)
		return
	}
	_, unread, err := db.CountUserNotifications(r.Context(), dbPool(), c.Sub)
	if err != nil {
		notificationsFailed(w, err)
		return
	}
	writeJSON(w, 200, map[string]any{"ok": true, "unread": unread})
}

func ReadAllNotifications(w http.ResponseWriter, r *http.Request) {
	c, ok := requireAuth(w, r)
	if !ok {
		return
	}
	n, err := db.MarkAllNotificationsRead(r.Context(), dbPool(), c.Sub)
	if err != nil {
		notificationsFailed(w, err)
		return
	}
	writeJSON(w, 200, map[string]any{"updated": n, "unread": 0})
}

// ticketURL is the ticket page of the app its owner uses.
func ticketURL(ctx context.Context, ownerID, ticketID string) string {
	if u, err := db.GetUserByID(ctx, dbPool(), ownerID); err == nil && u.Role == "courier" {
		return "/courier/support/" + ticketID
	}
	return "/customer/support/" + ticketID
}

// notifyTicket tells the owner of a ticket that something happened to it.
func notifyTicket(ctx context.Context, ownerID, senderID, ticketID, orderID, title, body string) {
	if ownerID == "" || ownerID == senderID {
		return
	}
	notifyUser(ctx, ownerID, senderID, notice{
		Title: title, Body: body, URL: ticketURL(ctx, ownerID, ticketID), Tag: "ticket-" + ticketID,
		TicketID: ticketID, OrderID: orderID,
	})
}

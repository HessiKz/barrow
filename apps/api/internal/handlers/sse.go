package handlers

import (
	"context"
	"encoding/json"
	"fmt"
	"log"
	"net/http"
	"os"
	"time"

	"github.com/barrow/api/internal/db"
)

func OrderLocationSSE(w http.ResponseWriter, r *http.Request) {
	w.Header().Set("Content-Type", "text/event-stream")
	w.Header().Set("Cache-Control", "no-cache")
	w.Header().Set("Connection", "keep-alive")

	orderID := r.PathValue("id")
	if orderID == "" {
		orderID = r.URL.Query().Get("id")
	}
	if orderID == "" {
		http.Error(w, "missing id", http.StatusBadRequest)
		return
	}

	flusher, ok := w.(http.Flusher)
	if !ok {
		http.Error(w, "SSE not supported", http.StatusInternalServerError)
		return
	}

	ctx := r.Context()
	ticker := time.NewTicker(3 * time.Second)
	defer ticker.Stop()

	fmt.Fprintf(w, "data: {\"event\":\"connected\"}\n\n")
	flusher.Flush()

	sendLatest := func() {
		locJSON, err := db.GetLatestLocationForOrder(context.Background(), db.Pool, orderID)
		if err != nil {
			return
		}
		fmt.Fprintf(w, "data: %s\n\n", locJSON)
		flusher.Flush()
	}
	sendLatest()

	for {
		select {
		case <-ctx.Done():
			return
		case <-ticker.C:
			sendLatest()
		}
	}
}

func PushSubscribe(w http.ResponseWriter, r *http.Request) {
	c, ok := requireAuth(w, r)
	if !ok {
		return
	}
	var body struct {
		Endpoint string `json:"endpoint"`
		P256dh   string `json:"p256dh"`
		Auth     string `json:"auth"`
	}
	if err := json.NewDecoder(r.Body).Decode(&body); err != nil {
		writeErr(w, 400, "invalid request")
		return
	}
	_, err := db.Pool.Exec(context.Background(),
		`INSERT INTO push_subscriptions (user_id, endpoint, p256dh, auth, updated_at)
		 VALUES ($1,$2,$3,$4,now())
		 ON CONFLICT (user_id) DO UPDATE SET endpoint=$2, p256dh=$3, auth=$4, updated_at=now()`,
		c.Sub, body.Endpoint, body.P256dh, body.Auth)
	if err != nil {
		log.Printf("push subscribe error: %v", err)
		writeErr(w, 500, "subscribe failed")
		return
	}
	writeJSON(w, 200, map[string]string{"status": "subscribed"})
}

func PushSend(w http.ResponseWriter, r *http.Request) {
	if _, ok := requireAuth(w, r); !ok {
		return
	}
	var body struct {
		Title   string `json:"title"`
		Message string `json:"message"`
		Role    string `json:"role"`
	}
	if err := json.NewDecoder(r.Body).Decode(&body); err != nil {
		writeErr(w, 400, "invalid request")
		return
	}

	vapidPublic := os.Getenv("VAPID_PUBLIC_KEY")
	vapidPrivate := os.Getenv("VAPID_PRIVATE_KEY")

	if vapidPublic == "" || vapidPrivate == "" {
		writeErr(w, 503, "push not configured (set VAPID keys)")
		return
	}

	query := `SELECT endpoint, p256dh, auth FROM push_subscriptions`
	var args []interface{}
	if body.Role != "" {
		query += ` WHERE user_id IN (SELECT id FROM users WHERE role=$1)`
		args = append(args, body.Role)
	}

	rows, err := db.Pool.Query(context.Background(), query, args...)
	if err != nil {
		writeErr(w, 500, "query failed")
		return
	}
	defer rows.Close()

	count := 0
	for rows.Next() {
		var endpoint, p256dh, auth string
		if err := rows.Scan(&endpoint, &p256dh, &auth); err != nil {
			continue
		}
		// In production, use web-push library to actually send
		count++
	}

	writeJSON(w, 200, map[string]any{"sent": count, "note": "push notifications require web-push library"})
}

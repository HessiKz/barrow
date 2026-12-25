package handlers

import (
	"encoding/base64"
	"encoding/json"
	"log"
	"net/http"
	"strings"

	"github.com/barrow/api/internal/db"
	"github.com/barrow/api/internal/services/push"
)

func validPushKey(s string, size int) bool {
	b, err := base64.RawURLEncoding.DecodeString(strings.TrimRight(s, "="))
	return err == nil && len(b) == size
}

// PushPublicKey tells the browser which key to subscribe with.
func PushPublicKey(w http.ResponseWriter, _ *http.Request) {
	cfg, ok := push.FromEnv()
	if !ok {
		writeJSON(w, 200, map[string]any{"enabled": false, "publicKey": ""})
		return
	}
	writeJSON(w, 200, map[string]any{"enabled": true, "publicKey": cfg.PublicKey})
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
	if push.ValidateEndpoint(body.Endpoint) != nil || !validPushKey(body.P256dh, 65) || !validPushKey(body.Auth, 16) {
		writeErr(w, 400, "اشتراک اعلان نامعتبر است")
		return
	}
	if err := db.SavePushSubscription(r.Context(), dbPool(), db.PushSubscription{
		UserID: c.Sub, Endpoint: body.Endpoint, P256dh: body.P256dh, Auth: body.Auth,
	}); err != nil {
		log.Printf("push subscribe: %v", err)
		writeErr(w, 500, "ثبت اعلان ناموفق بود")
		return
	}
	writeJSON(w, 200, map[string]string{"status": "subscribed"})
}

func PushUnsubscribe(w http.ResponseWriter, r *http.Request) {
	c, ok := requireAuth(w, r)
	if !ok {
		return
	}
	var body struct {
		Endpoint string `json:"endpoint"`
	}
	if err := json.NewDecoder(r.Body).Decode(&body); err != nil || body.Endpoint == "" {
		writeErr(w, 400, "invalid request")
		return
	}
	if err := db.DeletePushSubscription(r.Context(), dbPool(), c.Sub, body.Endpoint); err != nil {
		writeErr(w, 500, "لغو اعلان ناموفق بود")
		return
	}
	writeJSON(w, 200, map[string]string{"status": "unsubscribed"})
}

// PushSend lets an admin push a message to an audience.
func PushSend(w http.ResponseWriter, r *http.Request) {
	if _, ok := requireAdmin(w, r); !ok {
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
	title, message := strings.TrimSpace(body.Title), strings.TrimSpace(body.Message)
	if title == "" || message == "" || len([]rune(title)) > 200 || len([]rune(message)) > 1000 {
		writeErr(w, 400, "عنوان و متن لازم است")
		return
	}
	audience := "all"
	switch body.Role {
	case "customer", "customers":
		audience = "customers"
	case "courier", "couriers":
		audience = "couriers"
	case "", "all":
	default:
		writeErr(w, 400, "مخاطب نامعتبر است")
		return
	}
	if _, ok := push.FromEnv(); !ok {
		writeErr(w, 503, "اعلان مرورگر پیکربندی نشده است")
		return
	}
	pushBroadcast(notice{Title: title, Body: message, URL: "/"}, audience)
	writeJSON(w, 202, map[string]any{"queued": true})
}

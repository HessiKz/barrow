package handlers

import (
	"context"
	"crypto/ecdh"
	"crypto/rand"
	"encoding/base64"
	"net/http"
	"net/http/httptest"
	"sync/atomic"
	"testing"

	webpush "github.com/SherClockHolmes/webpush-go"
	"github.com/barrow/api/internal/db"
	"github.com/barrow/api/internal/services/push"
)

func TestPushSubscribeSendAndExpiry(t *testing.T) {
	e := setup(t)
	user := e.user("customer")
	key, err := ecdh.P256().GenerateKey(rand.Reader)
	if err != nil {
		t.Fatal(err)
	}
	enc := base64.RawURLEncoding.EncodeToString
	p256 := enc(key.PublicKey().Bytes())
	auth := enc(make([]byte, 16))
	for _, bad := range []string{"http://push.example.com/x", "https://127.0.0.1/x", "https://[::1]/x", "https://10.0.0.5/x", "https://localhost/x"} {
		code, _, _ := e.call(user, "POST", "/api/push/subscribe", `{"endpoint":"`+bad+`","p256dh":"`+p256+`","auth":"`+auth+`"}`)
		if code != 400 {
			t.Fatalf("%s accepted: %d", bad, code)
		}
	}
	for _, d := range []string{"one", "two"} {
		code, _, raw := e.call(user, "POST", "/api/push/subscribe", `{"endpoint":"https://push.example.com/`+d+`","p256dh":"`+p256+`","auth":"`+auth+`"}`)
		if code != 200 {
			t.Fatal(raw)
		}
	}
	if n := e.num(`SELECT count(*) FROM push_subscriptions WHERE user_id=$1`, user.id); n != 2 {
		t.Fatalf("%d devices", n)
	}

	var got atomic.Int32
	srv := httptest.NewTLSServer(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		got.Add(1)
		if r.URL.Path == "/gone" {
			w.WriteHeader(http.StatusGone)
			return
		}
		w.WriteHeader(http.StatusCreated)
	}))
	defer srv.Close()
	old := push.HTTPClient
	push.HTTPClient = srv.Client()
	defer func() { push.HTTPClient = old }()
	e.exec(`DELETE FROM push_subscriptions WHERE user_id=$1`, user.id)
	for _, d := range []string{"ok", "gone"} {
		e.exec(`INSERT INTO push_subscriptions (user_id, endpoint, p256dh, auth) VALUES ($1,$2,$3,$4)`, user.id, srv.URL+"/"+d, p256, auth)
	}
	private, public, err := webpush.GenerateVAPIDKeys()
	if err != nil {
		t.Fatal(err)
	}
	t.Setenv("VAPID_PUBLIC_KEY", public)
	t.Setenv("VAPID_PRIVATE_KEY", private)
	pushTo(notice{Title: "t", Body: "b"}, user.id)
	WaitBackground(context.Background())
	if got.Load() != 2 {
		t.Fatalf("%d requests", got.Load())
	}
	targets, err := db.PushTargets(context.Background(), db.Pool, []string{user.id})
	if err != nil || len(targets) != 1 {
		t.Fatalf("expired subscription kept: %d %v", len(targets), err)
	}
	if code, _, _ := e.call(user, "POST", "/api/push/send", `{"title":"a","message":"b"}`); code != 403 {
		t.Fatalf("non-admin broadcast %d", code)
	}
}

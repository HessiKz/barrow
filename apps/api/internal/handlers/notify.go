package handlers

import (
	"context"
	"encoding/json"
	"errors"
	"log"
	"sync"
	"time"

	"github.com/barrow/api/internal/db"
	"github.com/barrow/api/internal/services/push"
)

// notice is what a user is told. The service worker receives the same JSON.
type notice struct {
	Title string `json:"title"`
	Body  string `json:"body"`
	URL   string `json:"url"`
	Tag   string `json:"tag,omitempty"`
	// Detail replaces Body in the in-app list and is never pushed.
	Detail string `json:"-"`
	// TTL is how many seconds the push service may hold it; 0 is the default.
	TTL int `json:"-"`
	// What the in-app entry links to.
	OrderID  string `json:"-"`
	TicketID string `json:"-"`
}

const (
	maxPushBody   = 500
	maxBackground = 128
)

// lockScreen is what is safe and small enough to push. An over-long body cannot
// be encrypted and would silently reach nobody.
func lockScreen(n notice) notice {
	if body := []rune(n.Body); len(body) > maxPushBody {
		n.Body = string(body[:maxPushBody]) + "…"
	}
	return n
}

var (
	background sync.WaitGroup
	pushSlots  = make(chan struct{}, 8)
	taskSlots  = make(chan struct{}, maxBackground)
)

// WaitBackground lets shutdown finish notifications already being sent.
func WaitBackground(ctx context.Context) {
	done := make(chan struct{})
	go func() { background.Wait(); close(done) }()
	select {
	case <-done:
	case <-ctx.Done():
	}
}

func goBackground(timeout time.Duration, fn func(context.Context)) {
	if dbPool() == nil {
		return
	}
	select {
	case taskSlots <- struct{}{}:
	default:
		// Notifications are already stored in the app; only the push is skipped.
		log.Printf("background task dropped: %d already running", maxBackground)
		return
	}
	background.Add(1)
	go func() {
		defer background.Done()
		defer func() { <-taskSlots }()
		ctx, cancel := context.WithTimeout(context.Background(), timeout)
		defer cancel()
		defer func() {
			if p := recover(); p != nil {
				log.Printf("background task: %v", p)
			}
		}()
		fn(ctx)
	}()
}

// pushTo is replaced by tests to see what would be shown.
var pushTo = pushToDevices

// pushToDevices sends a push message to every device of the users, without blocking.
func pushToDevices(n notice, userIDs ...string) {
	goBackground(2*time.Minute, func(ctx context.Context) {
		cfg, ok := push.FromEnv()
		if !ok {
			return
		}
		targets, err := db.PushTargets(ctx, dbPool(), userIDs)
		if err != nil {
			log.Printf("push targets: %v", err)
			return
		}
		deliver(ctx, cfg, targets, n)
	})
}

func pushBroadcast(n notice, audience string) {
	goBackground(10*time.Minute, func(ctx context.Context) {
		cfg, ok := push.FromEnv()
		if !ok {
			return
		}
		targets, err := db.PushAudience(ctx, dbPool(), audience)
		if err != nil {
			log.Printf("push audience: %v", err)
			return
		}
		deliver(ctx, cfg, targets, n)
	})
}

func deliver(ctx context.Context, cfg push.Config, targets []db.PushSubscription, n notice) {
	payload, err := json.Marshal(lockScreen(n))
	if err != nil {
		return
	}
	cfg.TTL = n.TTL
	var wg sync.WaitGroup
	for _, t := range targets {
		select {
		case pushSlots <- struct{}{}:
		case <-ctx.Done():
			wg.Wait()
			return
		}
		wg.Add(1)
		go func(t db.PushSubscription) {
			defer wg.Done()
			defer func() { <-pushSlots }()
			err := push.Send(ctx, cfg, t.Endpoint, t.P256dh, t.Auth, payload)
			switch {
			case errors.Is(err, push.ErrGone):
				if derr := db.DropPushEndpoint(ctx, dbPool(), t.Endpoint); derr != nil {
					log.Printf("drop push subscription: %v", derr)
				}
			case err != nil:
				log.Printf("push send for user %s: %v", t.UserID, err)
			}
		}(t)
	}
	wg.Wait()
}

// notifyUser stores an in-app notification and pushes it.
func notifyUser(ctx context.Context, userID, senderID string, n notice) {
	if userID == "" || dbPool() == nil {
		return
	}
	if senderID == "" {
		senderID = userID
	}
	stored := n.Body
	if n.Detail != "" {
		stored = n.Detail
	}
	if err := db.CreateNotificationForUser(context.WithoutCancel(ctx), dbPool(), "operational", n.Title, stored, senderID, userID,
		db.NotificationLink{OrderID: n.OrderID, TicketID: n.TicketID, URL: n.URL}); err != nil {
		log.Printf("notify: %v", err)
	}
	pushTo(n, userID)
}

func customerOrderURL(id string) string { return "/order/track/" + id }
func courierOrderURL(id string) string  { return "/courier/orders/" + id }

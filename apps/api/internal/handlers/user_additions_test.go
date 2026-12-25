package handlers

import (
	"context"
	"net/http"
	"sync"
	"testing"

	"github.com/barrow/api/internal/db"
	"github.com/go-chi/chi/v5"
)

func userRouter() http.Handler {
	r := chi.NewRouter()
	r.Post("/api/orders/{id}/status", UpdateOrderStatus)
	r.Get("/notifications", ListNotifications)
	r.Get("/notifications/unread", UnreadNotifications)
	r.Post("/notifications/read-all", ReadAllNotifications)
	r.Post("/notifications/{id}/read", ReadNotification)
	r.Post("/admin/tickets/{id}/messages", AdminReplyTicket)
	r.Post("/admin/tickets/{id}/status", AdminTicketStatus)
	r.Post("/admin/tickets/{id}/resolve", AdminResolveTicket)
	r.Post("/admin/kyc/{userId}/decision", DecideKYC)
	r.Post("/tickets/{id}/messages", TicketMessages)
	r.Get("/terms", GetTerms)
	r.Get("/me", GetProfile)
	return r
}

// watchPushes records the URL of every push.
func watchPushes(t *testing.T) func() []string {
	var mu sync.Mutex
	var urls []string
	old := pushTo
	pushTo = func(n notice, _ ...string) { mu.Lock(); urls = append(urls, n.URL); mu.Unlock() }
	t.Cleanup(func() { pushTo = old })
	return func() []string { mu.Lock(); defer mu.Unlock(); return append([]string(nil), urls...) }
}

// newest is the latest notification of a person, after checking how many there are.
func (e *env) newest(p person, count int) map[string]any {
	e.t.Helper()
	_, _, raw := e.call(p, "GET", "/notifications", "")
	rows := decodeRows(e.t, raw)
	if len(rows) != count {
		e.t.Fatalf("%d notifications, want %d: %s", len(rows), count, raw)
	}
	return rows[0]
}

func (e *env) ticket(owner person, kind, payload string) string {
	return e.str(`INSERT INTO support_tickets (user_id, subject, kind, payload) VALUES ($1,'s',$2,NULLIF($3,'')::jsonb) RETURNING id::text`,
		owner.id, kind, payload)
}

func TestNotificationsLinkToTheirSubject(t *testing.T) {
	e := setup(t)
	e.router = userRouter()
	pushed := watchPushes(t)
	admin, cust, cour := e.user("admin"), e.user("customer"), e.courier("on_foot", "approved")
	check := func(got map[string]any, order, ticket any, url string) {
		t.Helper()
		if got["orderId"] != order || got["ticketId"] != ticket || got["url"] != url {
			t.Errorf("link %v %v %v, want %v %v %v", got["orderId"], got["ticketId"], got["url"], order, ticket, url)
		}
		if all := pushed(); len(all) == 0 || all[len(all)-1] != url {
			t.Errorf("push went to %v, want %s", all, url)
		}
	}
	ok := func(p person, path, body string) {
		t.Helper()
		if code, _, raw := e.call(p, "POST", path, body); code != 200 {
			t.Fatalf("%s: %d %s", path, code, raw)
		}
	}

	id := e.order(cust, cour, "matched", "cash")
	ok(cour, "/api/orders/"+id+"/status", `{"status":"picked_up"}`)
	check(e.newest(cust, 1), id, nil, "/order/track/"+id)

	mine := e.ticket(cust, "support", "")
	ok(admin, "/admin/tickets/"+mine+"/messages", `{"message":"salam"}`)
	check(e.newest(cust, 2), nil, mine, "/customer/support/"+mine)
	ok(admin, "/tickets/"+mine+"/messages", `{"message":"again"}`) // the same, through the user route
	check(e.newest(cust, 3), nil, mine, "/customer/support/"+mine)
	ok(admin, "/admin/tickets/"+mine+"/status", `{"status":"closed"}`)
	check(e.newest(cust, 4), nil, mine, "/customer/support/"+mine)
	ok(admin, "/admin/tickets/"+mine+"/status", `{"status":"closed"}`) // already closed: say nothing
	e.newest(cust, 4)

	theirs := e.ticket(cour, "refund", `{"orderId":"`+id+`","amount":5000}`)
	ok(admin, "/admin/tickets/"+theirs+"/resolve", "")
	check(e.newest(cour, 1), id, theirs, "/courier/support/"+theirs)

	applicant := e.courier("on_foot", "pending")
	ok(admin, "/admin/kyc/"+applicant.id+"/decision", `{"decision":"needs_in_person_review"}`)
	check(e.newest(applicant, 1), nil, nil, "/courier")

	// A broadcast and a row from before have no link.
	if err := db.BroadcastNotification(context.Background(), testPool, "operational", "couriers", "t", "m", admin.id); err != nil {
		t.Fatal(err)
	}
	got := e.newest(applicant, 2)
	if got["orderId"] != nil || got["ticketId"] != nil || got["url"] != nil {
		t.Error(got)
	}
	background.Wait()
}

func TestNotificationsReadAndPage(t *testing.T) {
	e := setup(t)
	e.router = userRouter()
	me, other := e.user("customer"), e.user("customer")
	for _, title := range []string{"one", "two", "three"} {
		if err := db.CreateNotificationForUser(context.Background(), testPool, "operational", title, "m", me.id, me.id, db.NotificationLink{}); err != nil {
			t.Fatal(err)
		}
	}
	unread := func(p person) float64 {
		t.Helper()
		_, body, raw := e.call(p, "GET", "/notifications/unread", "")
		n, ok := body["unread"].(float64)
		if !ok {
			t.Fatal(raw)
		}
		return n
	}
	_, _, raw := e.call(me, "GET", "/notifications", "") // old callers: a bare array
	all := decodeRows(t, raw)
	if len(all) != 3 || all[0]["title"] != "three" || unread(me) != 3 || unread(other) != 0 {
		t.Fatal(raw)
	}
	_, body, raw := e.call(me, "GET", "/notifications?pageSize=2&page=2", "")
	items, _ := body["items"].([]any)
	if len(items) != 1 || body["total"] != float64(3) || body["unread"] != float64(3) || body["page"] != float64(2) {
		t.Fatal(raw)
	}
	if code, _, raw := e.call(me, "GET", "/notifications?pageSize=500", ""); code != 400 {
		t.Fatal(raw)
	}
	id := all[0]["id"].(string)
	if code, _, raw := e.call(other, "POST", "/notifications/"+id+"/read", ""); code != 404 || unread(me) != 3 {
		t.Fatal("someone else marked it", code, raw)
	}
	if code, _, raw := e.call(me, "POST", "/notifications/nonsense/read", ""); code != 404 {
		t.Fatal(code, raw)
	}
	for i := 0; i < 2; i++ { // marking twice is fine
		if code, body, raw := e.call(me, "POST", "/notifications/"+id+"/read", ""); code != 200 || body["unread"] != float64(2) {
			t.Fatal(code, raw)
		}
	}
	if code, body, raw := e.call(me, "POST", "/notifications/read-all", ""); code != 200 || body["updated"] != float64(2) || unread(me) != 0 {
		t.Fatal(code, raw)
	}
}

func TestTermsAcceptanceIsVisible(t *testing.T) {
	e := setup(t)
	e.router = userRouter()
	ctx := context.Background()
	admin, cour := e.user("admin"), e.courier("on_foot", "approved")
	publish := func(version string) string {
		t.Helper()
		if err := db.PublishTermsVersion(ctx, testPool, "courier", version, "text", admin.id); err != nil {
			t.Fatal(err)
		}
		return e.str(`SELECT id::text FROM terms_versions WHERE role='courier' AND version=$1`, version)
	}
	read := func(p person) map[string]any {
		t.Helper()
		code, body, raw := e.call(p, "GET", "/terms?role=courier", "")
		if code != 200 {
			t.Fatal(raw)
		}
		return body
	}
	pending := func() any {
		_, body, _ := e.call(cour, "GET", "/me", "")
		return body["termsPending"]
	}
	first := publish("t-1")
	if got := read(person{}); got["accepted"] != nil {
		t.Fatal("guests get no acceptance", got)
	}
	if got := read(cour); got["accepted"] != false || got["acceptedAt"] != nil || got["acceptedVersion"] != nil || pending() != true {
		t.Fatal(got, pending())
	}
	if err := db.AcceptTerms(ctx, testPool, cour.id, first, "127.0.0.1"); err != nil {
		t.Fatal(err)
	}
	if got := read(cour); got["accepted"] != true || got["acceptedAt"] == nil || got["acceptedVersion"] != "t-1" || pending() != false {
		t.Fatal(got, pending())
	}
	publish("t-2")
	if got := read(cour); got["version"] != "t-2" || got["accepted"] != false || got["acceptedVersion"] != "t-1" || pending() != true {
		t.Fatal(got, pending())
	}
}

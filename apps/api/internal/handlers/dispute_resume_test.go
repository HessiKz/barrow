package handlers

import (
	"net/http"
	"testing"

	"github.com/go-chi/chi/v5"
)

// Accepting a corrected weight continues the trip from where it was paused,
// without skipping the pickup; rejecting it cancels the order.
func TestAcceptedDisputeResumesTheTrip(t *testing.T) {
	e := setup(t)
	cust, cour := e.user("customer"), e.courier("on_foot", "approved")
	pickups := func() int {
		return e.num(`SELECT count(*) FROM user_notifications un JOIN notifications n ON n.id=un.notification_id
			WHERE un.user_id=$1 AND n.title='مرسوله تحویل سفیر شد'`, cust.id)
	}
	post := func(p person, id, path, body string, want int) {
		t.Helper()
		if code, _, raw := e.call(p, "POST", "/api/orders/"+id+path, body); code != want {
			t.Fatalf("%s %s: %d %s", path, body, code, raw)
		}
	}
	status := func(id string) string { return e.str(`SELECT status::text FROM orders WHERE id=$1`, id) }
	pickedAt := func(id string) string {
		return e.str(`SELECT COALESCE(picked_up_at::text,'') FROM orders WHERE id=$1`, id)
	}
	for _, c := range []struct {
		steps  []string
		want   string
		legacy bool // recorded before order_status existed
	}{
		{nil, "matched", false},
		{[]string{"picked_up"}, "picked_up", false},
		{[]string{"picked_up", "in_transit"}, "in_transit", false},
		{nil, "matched", true},
		{[]string{"picked_up", "in_transit"}, "picked_up", true},
	} {
		before := pickups()
		id := e.order(cust, cour, "matched", "cash")
		for _, s := range c.steps {
			post(cour, id, "/status", `{"status":"`+s+`"}`, 200)
		}
		was := pickedAt(id)
		post(cour, id, "/dispute", `{"flaggedWeightKg":9}`, 201)
		if c.legacy {
			e.exec(`UPDATE weight_disputes SET order_status=NULL WHERE order_id=$1`, id)
		}
		post(cust, id, "/dispute/decision", `{"decision":"accept"}`, 200)
		if got := status(id); got != c.want {
			t.Errorf("%+v: status %s", c, got)
		}
		if now := pickedAt(id); now != was {
			t.Errorf("%+v: picked_up_at %q, was %q", c, now, was)
		}
		if c.want == "matched" {
			post(cour, id, "/status", `{"status":"in_transit"}`, 409)
			post(cour, id, "/status", `{"status":"delivered","cashCollected":true}`, 409)
			post(cour, id, "/status", `{"status":"picked_up"}`, 200)
			if pickedAt(id) == "" || pickups()-before != 1 {
				t.Errorf("%+v: pickup after the decision: %q, %d notices", c, pickedAt(id), pickups()-before)
			}
		}
		e.exec(`UPDATE orders SET status='cancelled' WHERE id=$1`, id) // frees the courier
	}

	id := e.order(cust, cour, "matched", "cash")
	post(cour, id, "/dispute", `{"flaggedWeightKg":9}`, 201)
	post(cour, id, "/status", `{"status":"picked_up"}`, 403)
	post(cust, id, "/dispute/decision", `{"decision":"reject"}`, 200)
	if status(id) != "cancelled" || pickedAt(id) != "" {
		t.Errorf("rejected: status %s, picked up %q", status(id), pickedAt(id))
	}
}

func TestOwnTicketsCarryKindWithoutPayload(t *testing.T) {
	e := setup(t)
	r := chi.NewRouter()
	r.Get("/tickets", ListTickets)
	e.router = http.Handler(r)
	user, other := e.user("courier"), e.user("courier")
	e.exec(`INSERT INTO support_tickets (user_id, subject, kind, payload) VALUES
		($1,'any subject','payout','{"amount":5000,"sheba":"IR1"}'), ($2,'other','refund',NULL)`, user.id, other.id)
	code, _, raw := e.call(user, "GET", "/tickets", "")
	items := decodeRows(t, raw)
	if code != 200 || len(items) != 1 || items[0]["kind"] != "payout" || len(items[0]) != 5 {
		t.Fatalf("tickets: %d %s", code, raw)
	}
}

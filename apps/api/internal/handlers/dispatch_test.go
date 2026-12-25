package handlers

import (
	"context"
	"errors"
	"fmt"
	"math/rand"
	"strings"
	"sync"
	"testing"
	"time"

	"github.com/barrow/api/internal/db"
	"github.com/barrow/api/internal/dispatch"
	"github.com/barrow/api/internal/services/routing"
	"github.com/barrow/api/internal/types"
	"github.com/go-chi/chi/v5"
)

type denv struct {
	// Set by release before it calls prepare.
	sender, holder person
	*env
	mu     sync.Mutex
	pushes []notice
}

// dispatchEnv starts from an empty dispatcher: no searches, offers or couriers
// online, and the given mode.
func dispatchEnv(t *testing.T, mode string) *denv {
	t.Helper()
	d := &denv{env: setup(t)}
	r := d.router.(*chi.Mux)
	r.Get("/api/courier/offer", GetCourierOffer)
	r.Post("/api/courier/offers/{id}/accept", AcceptCourierOffer)
	r.Post("/api/courier/offers/{id}/decline", DeclineCourierOffer)
	r.Get("/api/admin/dispatch/metrics", DispatchMetrics)
	r.Get("/api/orders", ListOrders)
	r.Put("/api/courier/availability", UpdateCourierAvailability)
	r.Post("/api/courier/location", UpdateCourierLocation)
	r.Post("/api/courier/vehicles/{id}/activate", ActivateCourierVehicle)
	r.Post("/api/admin/orders/{id}/cancel", AdminCancelOrder)
	r.Post("/api/admin/users/{id}/active", AdminSetUserActive)
	r.Get("/api/orders/{id}/messages", ListOrderMessages)
	r.Post("/api/orders/{id}/messages", PostOrderMessage)

	reset := func() {
		d.exec(`DELETE FROM dispatch_offers`)
		d.exec(`DELETE FROM order_dispatch`)
		d.exec(`DELETE FROM dispatch_eta_factor`)
		d.exec(`UPDATE dispatch_config SET mode='off', offer_seconds=30, max_rounds=4, search_seconds=120, hold_seconds=0, value_weight=0, learned_at=NULL`)
		d.exec(`UPDATE courier_profiles SET is_online=false`)
		d.exec(`DELETE FROM app_settings WHERE key='order_expiry_since'`)
	}
	oldRoute, oldMatrix, oldPush := routeFn, roadMatrix, pushTo
	routeFn = func(_, _, _, _ float64) (int, int, error) { return 2000, 1500, nil }
	roadMatrix = func(context.Context, string, []dispatch.Point, dispatch.Point) ([]dispatch.Leg, error) {
		return nil, routing.ErrMatrixLimited
	}
	pushTo = func(n notice, _ ...string) {
		d.mu.Lock()
		defer d.mu.Unlock()
		d.pushes = append(d.pushes, n)
	}
	t.Cleanup(func() {
		background.Wait()
		routeFn, roadMatrix, pushTo = oldRoute, oldMatrix, oldPush
		reset()
	})
	reset()
	d.mode(mode)
	return d
}

func (d *denv) mode(m string) { d.exec(`UPDATE dispatch_config SET mode=$1`, m) }

func (d *denv) pushed() []notice {
	d.mu.Lock()
	defer d.mu.Unlock()
	return append([]notice(nil), d.pushes...)
}

// rider is an approved on-foot courier, online, metres north of the pickup.
func (d *denv) rider(metres float64) person {
	p := d.courier("on_foot", "approved")
	d.exec(`UPDATE courier_profiles SET is_online=true, online_since=now(), last_seen_at=now(), location_at=now(),
		current_location=ST_SetSRID(ST_MakePoint(51.4, 35.7 + $2::float8/111000), 4326)::geography WHERE user_id=$1`, p.id, metres)
	return p
}

func (d *denv) place(c person) string {
	d.t.Helper()
	code, out, raw := d.call(c, "POST", "/api/orders", `{`+orderJSON+`}`)
	if code != 201 {
		d.t.Fatalf("create: %d %s", code, raw)
	}
	return out["id"].(string)
}

func (d *denv) tick() {
	d.t.Helper()
	if err := dispatchTick(context.Background()); err != nil {
		d.t.Fatalf("tick: %v", err)
	}
}

// offer is the courier's offer id, or "".
func (d *denv) offer(c person) string {
	d.t.Helper()
	code, out, raw := d.call(c, "GET", "/api/courier/offer", "")
	if code != 200 {
		d.t.Fatalf("offer: %d %s", code, raw)
	}
	if o, ok := out["offer"].(map[string]any); ok {
		return o["id"].(string)
	}
	return ""
}

func (d *denv) answer(c person, offer, how string) (int, map[string]any) {
	d.t.Helper()
	code, out, _ := d.call(c, "POST", "/api/courier/offers/"+offer+"/"+how, "")
	return code, out
}

func (d *denv) lapse() {
	d.exec(`UPDATE dispatch_offers SET offered_at=offered_at - interval '1 minute', expires_at=expires_at - interval '1 minute' WHERE status='pending'`)
}

func (d *denv) orderIs(id, want string) {
	d.t.Helper()
	if got := d.str(`SELECT status::text || ' ' || COALESCE(courier_id::text,'-') FROM orders WHERE id=$1`, id); got != want {
		d.t.Fatalf("order is %q, want %q", got, want)
	}
}

func (d *denv) statuses(order string) string {
	return d.str(`SELECT COALESCE(string_agg(status, ',' ORDER BY round, offered_at), '') FROM dispatch_offers WHERE order_id=$1`, order)
}

func (d *denv) phase(order string) string {
	return d.str(`SELECT phase || ' ' || COALESCE(open_reason,'-') FROM order_dispatch WHERE order_id=$1`, order)
}

// sound checks what must hold whatever raced.
func (d *denv) sound() {
	d.t.Helper()
	checks := map[string]string{
		"courier with two pending offers": `SELECT count(*) FROM (SELECT courier_id FROM dispatch_offers WHERE status='pending' GROUP BY 1 HAVING count(*)>1) x`,
		"busy courier with an offer": `SELECT count(*) FROM dispatch_offers f WHERE f.status='pending' AND EXISTS
			(SELECT 1 FROM orders o WHERE o.courier_id=f.courier_id AND o.status IN ('matched','picked_up','weight_dispute_pending','in_transit'))`,
		"pending offer on an order that is gone": `SELECT count(*) FROM dispatch_offers f JOIN orders o ON o.id=f.order_id WHERE f.status='pending' AND o.status<>'placed'`,
		"courier with two deliveries":            `SELECT count(*) FROM (SELECT courier_id FROM orders JOIN order_dispatch ON order_id=id WHERE status='matched' GROUP BY 1 HAVING count(*)>1) x`,
		"accepted offer that does not match the order": `SELECT count(*) FROM dispatch_offers f JOIN orders o ON o.id=f.order_id
			WHERE f.status='accepted' AND o.courier_id IS DISTINCT FROM f.courier_id AND o.status<>'cancelled'`,
		"courier asked twice": `SELECT count(*) FROM (SELECT order_id, courier_id FROM dispatch_offers WHERE status<>'shadow' GROUP BY 1,2 HAVING count(*)>1) x`,
	}
	for name, sql := range checks {
		if n := d.num(sql); n != 0 {
			d.t.Fatalf("%s: %d", name, n)
		}
	}
}

func TestDispatchOfferAcceptAndPush(t *testing.T) {
	d := dispatchEnv(t, db.DispatchOn)
	cust, near, far := d.user("customer"), d.rider(300), d.rider(900)
	order := d.place(cust)
	_, got, _ := d.call(cust, "GET", "/api/orders/"+order, "")
	if s, _ := got["dispatch"].(map[string]any); s == nil || s["phase"] != "searching" || s["offered"] != false {
		t.Fatalf("searching: %v", got["dispatch"])
	}
	d.tick()
	if d.offer(far) != "" {
		t.Fatal("two couriers asked at once")
	}
	code, out, raw := d.call(near, "GET", "/api/courier/offer", "")
	o, _ := out["offer"].(map[string]any)
	if code != 200 || o == nil || out["mode"] != "on" {
		t.Fatalf("offer: %d %s", code, raw)
	}
	if strings.Contains(raw, "09120000001") || strings.Contains(raw, "recipientPhone") {
		t.Fatalf("recipient phone in the offer: %s", raw)
	}
	if rem := o["remainingMs"].(float64); rem <= 25000 || rem > 30000 || o["totalMs"].(float64) != 30000 || o["etaSource"] != "estimate" {
		t.Fatalf("times: %s", raw)
	}
	_, got, _ = d.call(cust, "GET", "/api/orders/"+order, "")
	if s := got["dispatch"].(map[string]any); s["offered"] != true {
		t.Fatalf("offered: %v", s)
	}
	var push notice
	for _, n := range d.pushed() {
		if strings.HasPrefix(n.Tag, "offer-") {
			push = n
		}
	}
	if push.Title != "یک بار برای شما" || push.URL != "/courier" || push.TTL != 30 || push.Tag != "offer-"+o["id"].(string) {
		t.Fatalf("push: %+v", push)
	}
	for _, secret := range []string{"علی", "09120000001", " a", " b"} {
		if strings.Contains(push.Body, secret) {
			t.Fatalf("push body names %q: %s", secret, push.Body)
		}
	}
	id := o["id"].(string)
	if code, _ := d.answer(far, id, "accept"); code != 404 {
		t.Fatalf("someone else's offer: %d", code)
	}
	if code, _ := d.answer(near, "nonsense", "accept"); code != 404 {
		t.Fatalf("bad id: %d", code)
	}
	for range 2 {
		code, res := d.answer(near, id, "accept")
		if code != 200 || res["status"] != "matched" || res["orderId"] != order {
			t.Fatalf("accept: %d %v", code, res)
		}
	}
	d.orderIs(order, "matched "+near.id)
	if code, res := d.answer(near, id, "decline"); code != 409 || res["code"] != "offer_accepted" {
		t.Fatalf("decline after accept: %d %v", code, res)
	}
	_, got, _ = d.call(cust, "GET", "/api/orders/"+order, "")
	if got["dispatch"] != nil {
		t.Fatalf("dispatch after match: %v", got["dispatch"])
	}
	d.sound()
}

func TestDispatchParallelAccepts(t *testing.T) {
	d := dispatchEnv(t, db.DispatchOn)
	cust, a, b := d.user("customer"), d.rider(300), d.rider(900)
	order := d.place(cust)
	d.tick()
	id := d.offer(a)
	var wg sync.WaitGroup
	codes := make(chan int, 32)
	for range 8 {
		for _, f := range []func() int{
			func() int { c, _ := d.answer(a, id, "accept"); return c },
			func() int { c, _, _ := d.call(a, "POST", "/api/orders/"+order+"/accept", ""); return c },
			func() int { c, _, _ := d.call(b, "POST", "/api/orders/"+order+"/accept", ""); return c + 1000 },
		} {
			wg.Add(1)
			go func() { defer wg.Done(); codes <- f() }()
		}
	}
	wg.Wait()
	close(codes)
	ok := 0
	for c := range codes {
		if c == 1200 {
			t.Fatal("the other courier got the order")
		}
		if c == 200 {
			ok++
		}
	}
	if ok < 8 {
		t.Fatalf("only %d successes: every repeat of the offer accept must answer 200", ok)
	}
	d.orderIs(order, "matched "+a.id)
	if s := d.statuses(order); s != "accepted" {
		t.Fatal(s)
	}
	d.sound()
}

func TestDispatchAcceptRaces(t *testing.T) {
	d := dispatchEnv(t, db.DispatchOn)
	cust := d.user("customer")
	rivals := map[string]func(c person, order, offer string){
		"expiry": func(c person, order, offer string) {
			// The deadline falls somewhere around the answer.
			d.exec(`UPDATE dispatch_offers SET expires_at=now() - interval '2 seconds' + make_interval(secs => $2) WHERE id=$1`,
				offer, float64(rand.Intn(20))/1000)
			time.Sleep(time.Duration(rand.Intn(20)) * time.Millisecond)
			d.tick()
		},
		"cancel": func(c person, order, offer string) {
			time.Sleep(time.Duration(rand.Intn(4)) * time.Millisecond)
			d.call(cust, "POST", "/api/orders/"+order+"/status", `{"status":"cancelled"}`)
		},
		"decline": func(c person, order, offer string) {
			time.Sleep(time.Duration(rand.Intn(8)) * time.Millisecond)
			d.answer(c, offer, "decline")
		},
		"offline": func(c person, order, offer string) {
			d.call(c, "PUT", "/api/courier/availability", `{"online":false}`)
		},
	}
	for name, rival := range rivals {
		t.Run(name, func(t *testing.T) {
			results := map[string]int{}
			for range 12 {
				d.exec(`UPDATE courier_profiles SET is_online=false`)
				c := d.rider(300)
				order := d.place(cust)
				d.tick()
				offer := d.offer(c)
				if offer == "" {
					t.Fatal("no offer")
				}
				var code int
				var res map[string]any
				var wg sync.WaitGroup
				wg.Add(2)
				go func() {
					defer wg.Done()
					// Some rounds let the rival go first, others the answer.
					time.Sleep(time.Duration(rand.Intn(8)) * time.Millisecond)
					code, res = d.answer(c, offer, "accept")
				}()
				go func() { defer wg.Done(); rival(c, order, offer) }()
				wg.Wait()
				state := d.str(`SELECT o.status::text || '/' || f.status || '/' || (o.courier_id IS NOT NULL)
					FROM dispatch_offers f JOIN orders o ON o.id=f.order_id WHERE f.id=$1`, offer)
				switch state {
				case "matched/accepted/true", "placed/expired/false", "placed/declined/false",
					"placed/cancelled/false", "cancelled/cancelled/false", "cancelled/accepted/true":
				default:
					t.Fatalf("state %s after accept answered %d %v", state, code, res)
				}
				if accepted := strings.Contains(state, "/accepted/"); accepted != (code == 200) {
					t.Fatalf("answer %d %v but state %s", code, res, state)
				}
				results[state]++
				d.sound()
				d.exec(`UPDATE orders SET status='cancelled' WHERE id=$1`, order)
			}
			t.Log(results)
		})
	}
}

func TestDispatchRefusalAndSilence(t *testing.T) {
	d := dispatchEnv(t, db.DispatchOn)
	cust, a, b := d.user("customer"), d.rider(300), d.rider(900)
	order := d.place(cust)
	d.tick()
	first := d.offer(a)
	for range 2 {
		if code, res := d.answer(a, first, "decline"); code != 200 || res["status"] != "declined" {
			t.Fatalf("decline: %d %v", code, res)
		}
	}
	d.tick()
	second := d.offer(b)
	if second == "" || d.offer(a) != "" {
		t.Fatal("refusal did not move to the next courier")
	}
	d.lapse()
	if d.offer(b) != "" {
		t.Fatal("an offer past its time is still shown")
	}
	if code, res := d.answer(b, second, "accept"); code != 409 || res["code"] != "offer_expired" {
		t.Fatalf("late accept: %d %v", code, res)
	}
	if code, _ := d.answer(b, second, "decline"); code != 200 {
		t.Fatalf("decline after expiry: %d", code)
	}
	d.tick()
	if s := d.statuses(order); s != "declined,expired" || d.phase(order) != "open no_courier" {
		t.Fatal(s, " ", d.phase(order))
	}
	d.sound()
}

func TestDispatchCoolingDownAfterThreeSilences(t *testing.T) {
	d := dispatchEnv(t, db.DispatchOn)
	cust, c := d.user("customer"), d.rider(300)
	for i := range 3 {
		d.place(cust)
		d.tick()
		if d.offer(c) == "" {
			t.Fatalf("no offer %d", i+1)
		}
		d.lapse()
		d.tick()
		if n := d.num(`SELECT count(*) FROM dispatch_offers WHERE courier_id=$1 AND status='expired'`, c.id); n != i+1 {
			t.Fatalf("expired %d", n)
		}
	}
	order := d.place(cust)
	d.tick()
	if d.offer(c) != "" || d.phase(order) != "open no_courier" {
		t.Fatal("cooling down courier was asked")
	}
	if code, _, raw := d.call(c, "POST", "/api/orders/"+order+"/accept", ""); code != 200 {
		t.Fatalf("the open list must still work: %d %s", code, raw)
	}
	d.exec(`UPDATE orders SET status='delivered' WHERE id=$1`, order)
	d.exec(`UPDATE dispatch_offers SET offered_at=offered_at - interval '11 minutes', expires_at=expires_at - interval '11 minutes'`)
	d.place(cust)
	d.tick()
	if d.offer(c) == "" {
		t.Fatal("still cooling after ten minutes")
	}
	// Three refusals are answers, not silence.
	d.exec(`UPDATE dispatch_offers SET status='declined'`)
	d.exec(`UPDATE dispatch_offers SET offered_at=now(), expires_at=now()`)
	d.exec(`UPDATE order_dispatch SET next_attempt_at=NULL`)
	d.place(cust)
	d.tick()
	if d.offer(c) == "" {
		t.Fatal("refusals paused the courier")
	}
}

func TestDispatchOpensAfterTheLimits(t *testing.T) {
	d := dispatchEnv(t, db.DispatchOn)
	cust, a, b := d.user("customer"), d.rider(300), d.rider(900)
	d.exec(`UPDATE dispatch_config SET max_rounds=1`)
	order := d.place(cust)
	d.tick()
	d.answer(a, d.offer(a), "decline")
	d.tick()
	if d.offer(b) != "" || d.phase(order) != "open max_rounds" {
		t.Fatal("max rounds: ", d.phase(order))
	}
	_, got, _ := d.call(cust, "GET", "/api/orders/"+order, "")
	if s := got["dispatch"].(map[string]any); s["phase"] != "open" {
		t.Fatal(s)
	}
	if !strings.Contains(d.radar(b), order) {
		t.Fatal("open order not listed")
	}

	d.exec(`UPDATE dispatch_config SET max_rounds=4`)
	old := d.place(cust)
	d.exec(`UPDATE order_dispatch SET search_started_at=now() - interval '121 seconds' WHERE order_id=$1`, old)
	d.tick()
	if d.phase(old) != "open timeout" || d.offer(a) != "" {
		t.Fatal("timeout: ", d.phase(old))
	}
	d.exec(`UPDATE courier_profiles SET location_at=now() - interval '121 seconds'`)
	stale := d.place(cust)
	d.tick()
	if d.phase(stale) != "open no_courier" {
		t.Fatal("old positions: ", d.phase(stale))
	}
}

func (d *denv) radar(c person) string {
	d.t.Helper()
	code, _, raw := d.call(c, "GET", "/api/orders/available?lat=35.7&lng=51.4&radius=30000", "")
	if code != 200 {
		d.t.Fatalf("radar: %d %s", code, raw)
	}
	return raw
}

func TestDispatchOpenListWhileSearching(t *testing.T) {
	d := dispatchEnv(t, db.DispatchOn)
	cust, a, b := d.user("customer"), d.rider(300), d.rider(900)
	order := d.place(cust)
	if strings.Contains(d.radar(a), order) {
		t.Fatal("listed before any offer")
	}
	code, out, _ := d.call(b, "POST", "/api/orders/"+order+"/accept", "")
	if code != 409 || out["code"] != "offered_to_other" {
		t.Fatalf("accept while searching: %d %v", code, out)
	}
	d.tick()
	if strings.Contains(d.radar(a), order) || strings.Contains(d.radar(b), order) {
		t.Fatal("listed while offered")
	}
	code, out, _ = d.call(b, "POST", "/api/orders/"+order+"/accept", "")
	if code != 409 || out["code"] != "offered_to_other" {
		t.Fatalf("accept while offered: %d %v", code, out)
	}
	if code, _, raw := d.call(a, "POST", "/api/orders/"+order+"/accept", ""); code != 200 {
		t.Fatalf("holder: %d %s", code, raw)
	}
	if s := d.statuses(order); s != "accepted" {
		t.Fatal(s)
	}
	d.sound()
}

// A courier who takes another order from the list loses the offer in hand.
func TestDispatchNoOfferWhileBusy(t *testing.T) {
	d := dispatchEnv(t, db.DispatchOn)
	cust, c := d.user("customer"), d.rider(300)
	first := d.place(cust)
	d.exec(`UPDATE order_dispatch SET phase='open', next_attempt_at=NULL WHERE order_id=$1`, first)
	second := d.place(cust)
	d.tick()
	if d.offer(c) == "" {
		t.Fatal("no offer")
	}
	if code, _, raw := d.call(c, "POST", "/api/orders/"+first+"/accept", ""); code != 200 {
		t.Fatal(raw)
	}
	if s := d.statuses(second); s != "cancelled" {
		t.Fatal(s)
	}
	d.tick()
	if d.offer(c) != "" {
		t.Fatal("busy courier was asked")
	}
	d.sound()
}

func TestDispatchOfferEndsWithItsReason(t *testing.T) {
	d := dispatchEnv(t, db.DispatchOn)
	cust, admin := d.user("customer"), d.user("admin")
	for name, act := range map[string]func(c person, order string){
		"sender cancels": func(_ person, order string) {
			d.call(cust, "POST", "/api/orders/"+order+"/status", `{"status":"cancelled"}`)
		},
		"admin cancels": func(_ person, order string) {
			d.call(admin, "POST", "/api/admin/orders/"+order+"/cancel", `{}`)
		},
		"order expires": func(_ person, order string) {
			d.exec(`INSERT INTO app_settings (key, value) VALUES ('order_expiry_since', (now() - interval '2 hours')::text)`)
			d.exec(`UPDATE orders SET created_at=now() - interval '31 minutes' WHERE id=$1`, order)
			d.exec(`UPDATE order_dispatch SET search_started_at=now() - interval '31 minutes' WHERE order_id=$1`, order)
			expireUnmatched(context.Background())
		},
		"courier goes offline": func(c person, _ string) {
			d.call(c, "PUT", "/api/courier/availability", `{"online":false}`)
		},
		"courier is blocked": func(c person, _ string) {
			d.call(admin, "POST", "/api/admin/users/"+c.id+"/active", `{"active":false}`)
		},
		"courier loses approval": func(c person, _ string) {
			if err := db.UpdateKYCStatus(context.Background(), d.pool, c.id, "rejected", nil, admin.id); err != nil {
				t.Fatal(err)
			}
		},
		"courier changes vehicle": func(c person, _ string) {
			v := d.str(`INSERT INTO courier_vehicles (courier_id, tier, title, color, notes) VALUES ($1,'two_wheel','t','c','') RETURNING id::text`, c.id)
			d.exec("INSERT INTO courier_vehicle_photos (vehicle_id, url) VALUES ($1,'/p.jpg')", v)
			if code, _, raw := d.call(c, "POST", "/api/courier/vehicles/"+v+"/activate", ""); code != 200 {
				t.Fatal(raw)
			}
		},
	} {
		t.Run(name, func(t *testing.T) {
			d.exec(`UPDATE courier_profiles SET is_online=false`)
			c := d.rider(300)
			order := d.place(cust)
			d.tick()
			offer := d.offer(c)
			if offer == "" {
				t.Fatal("no offer")
			}
			act(c, order)
			if s := d.statuses(order); s != "cancelled" {
				t.Fatalf("offer is %s", s)
			}
			if code, res := d.answer(c, offer, "accept"); code == 200 {
				t.Fatalf("accepted a dead offer: %v", res)
			}
			d.sound()
			d.exec(`UPDATE orders SET status='cancelled' WHERE id=$1`, order)
		})
	}
}

func TestDispatchTwoLoops(t *testing.T) {
	d := dispatchEnv(t, db.DispatchOn)
	cust := d.user("customer")
	var couriers []person
	for i := range 12 {
		couriers = append(couriers, d.rider(float64(100+i*70)))
	}
	var orders []string
	for range 16 {
		orders = append(orders, d.place(cust))
	}
	ctx, stop := context.WithTimeout(context.Background(), 8*time.Second)
	defer stop()
	var wg sync.WaitGroup
	var mu sync.Mutex
	var failures []error
	for range 2 {
		wg.Add(1)
		go func() {
			defer wg.Done()
			for ctx.Err() == nil {
				if err := dispatchTick(context.Background()); err != nil {
					mu.Lock()
					failures = append(failures, err)
					mu.Unlock()
				}
				time.Sleep(10 * time.Millisecond)
			}
		}()
	}
	for _, c := range couriers {
		wg.Add(1)
		go func() {
			defer wg.Done()
			for ctx.Err() == nil {
				if id := d.offer(c); id != "" {
					switch rand.Intn(3) {
					case 0:
						d.answer(c, id, "accept")
					case 1:
						d.answer(c, id, "decline")
					default:
						d.exec(`UPDATE dispatch_offers SET expires_at=now() - interval '3 seconds' WHERE id=$1 AND status='pending'`, id)
					}
				}
				time.Sleep(50 * time.Millisecond)
			}
		}()
	}
	for ctx.Err() == nil {
		d.sound()
		time.Sleep(100 * time.Millisecond)
	}
	wg.Wait()
	if len(failures) > 0 {
		t.Fatal(errors.Join(failures...))
	}
	d.sound()
	d.lapse()
	d.tick()
	if n := d.num(`SELECT count(*) FROM dispatch_offers WHERE status='pending' AND expires_at < now()`); n != 0 {
		t.Fatalf("%d offers never ended", n)
	}
	t.Log("offers by status: ", d.str(`SELECT string_agg(status || '=' || n, ' ') FROM (SELECT status, count(*) n FROM dispatch_offers GROUP BY 1 ORDER BY 1) x`),
		" orders: ", len(orders), " matched: ", d.num(`SELECT count(*) FROM orders WHERE status='matched' AND customer_id=$1`, cust.id))
}

// release has a courier accept and then give up the order, with prepare between.
func (d *denv) release(prepare func(order string)) (cust, first, next person, order string) {
	d.t.Helper()
	cust, first, next = d.user("customer"), d.rider(300), d.rider(900)
	d.sender, d.holder = cust, first
	order = d.place(cust)
	d.tick()
	if code, res := d.answer(first, d.offer(first), "accept"); code != 200 {
		d.t.Fatal(res)
	}
	if prepare != nil {
		prepare(order)
	}
	code, out, raw := d.call(first, "POST", "/api/orders/"+order+"/status", `{"status":"cancelled"}`)
	if code != 200 || out["status"] != "placed" || out["released"] != true {
		d.t.Fatalf("release: %d %s", code, raw)
	}
	d.orderIs(order, "placed -")
	if s := d.statuses(order); s != "released" {
		d.t.Fatal(s)
	}
	return cust, first, next, order
}

// searchAgainNow undoes the ageing a test did to the search.
func (d *denv) searchAgainNow(order string) {
	d.exec(`UPDATE order_dispatch SET search_started_at=now(), next_attempt_at=now() WHERE order_id=$1`, order)
}

func (d *denv) takeAgain(first, next person, order string) {
	d.t.Helper()
	d.tick()
	if d.offer(first) != "" {
		d.t.Fatal("the released courier was asked again")
	}
	if code, res := d.answer(next, d.offer(next), "accept"); code != 200 {
		d.t.Fatal(res)
	}
	d.orderIs(order, "matched "+next.id)
	d.sound()
}

func (d *denv) expiryOn() {
	d.exec(`INSERT INTO app_settings (key, value) VALUES ('order_expiry_since', (now() - interval '2 hours')::text)`)
}

func TestDispatchReleaseUnpaid(t *testing.T) {
	d := dispatchEnv(t, db.DispatchOn)
	d.expiryOn()
	cust, first, next, order := d.release(func(order string) {
		d.exec(`UPDATE orders SET created_at=now() - interval '50 minutes' WHERE id=$1`, order)
		d.exec(`INSERT INTO order_messages (order_id, sender_id, sender_role, message) SELECT id, customer_id, 'customer', 'old-secret' FROM orders WHERE id=$1`, order)
	})
	if code, _, _ := d.call(first, "POST", "/api/orders/"+order+"/status", `{"status":"cancelled"}`); code != 403 {
		t.Fatalf("second tap: %d", code)
	}
	d.orderIs(order, "placed -")
	var told bool
	for _, n := range d.pushed() {
		told = told || n.Body == "سفیر انصراف داد. دنبال سفیر دیگری می‌گردیم."
	}
	if !told {
		t.Fatal("sender not told")
	}
	// The wait starts again, so the old order is not expired now.
	expireUnmatched(context.Background())
	d.orderIs(order, "placed -")
	_, got, _ := d.call(cust, "GET", "/api/orders/"+order, "")
	at, err := time.Parse(time.RFC3339, got["searchExpiresAt"].(string))
	if err != nil || time.Until(at) < 29*time.Minute || time.Until(at) > 30*time.Minute {
		t.Fatalf("expiry %v %v", got["searchExpiresAt"], err)
	}
	d.takeAgain(first, next, order)
	_, _, chat := d.call(next, "GET", "/api/orders/"+order+"/messages", "")
	if strings.Contains(chat, "old-secret") {
		t.Fatal("the next courier reads the earlier chat: ", chat)
	}
	d.call(next, "POST", "/api/orders/"+order+"/status", `{"status":"cancelled"}`)
	d.exec(`UPDATE order_dispatch SET search_started_at=now() - interval '31 minutes' WHERE order_id=$1`, order)
	expireUnmatched(context.Background())
	d.orderIs(order, "cancelled -")
}

func TestDispatchReleasePaid(t *testing.T) {
	d := dispatchEnv(t, db.DispatchOn)
	d.expiryOn()
	_, first, next, order := d.release(func(order string) {
		d.exec(`INSERT INTO payments (order_id, authority, amount, status, verified_at) SELECT id, 'paid-'||id, quoted_price, 'verified', now() FROM orders WHERE id=$1`, order)
		d.exec(`UPDATE orders SET payment_status='paid', payment_method='online', paid_amount=quoted_price WHERE id=$1`, order)
	})
	if s := d.str(`SELECT payment_status::text || '/' || (paid_amount=quoted_price) FROM orders WHERE id=$1`, order); s != "paid/true" {
		t.Fatal(s)
	}
	if n := d.num(`SELECT count(*) FROM support_tickets WHERE payload->>'orderId'=$1`, order); n != 0 {
		t.Fatal("a refund was opened")
	}
	d.exec(`UPDATE order_dispatch SET search_started_at=now() - interval '31 minutes' WHERE order_id=$1`, order)
	d.exec(`UPDATE orders SET created_at=now() - interval '31 minutes' WHERE id=$1`, order)
	expireUnmatched(context.Background())
	d.orderIs(order, "placed -")
	d.searchAgainNow(order)
	d.takeAgain(first, next, order)
}

func TestDispatchReleasePaymentInFlight(t *testing.T) {
	d := dispatchEnv(t, db.DispatchOn)
	gateway := d.gateway()
	_, first, next, order := d.release(func(order string) { d.pendingPayment(order, "fly-"+order[:8], 70000) })
	auth := "fly-" + order[:8]
	if s := d.str(`SELECT status FROM payments WHERE authority=$1`, auth); s != "cancelled" {
		t.Fatal(s)
	}
	if gateway.Load() != 0 {
		t.Fatal("gateway called")
	}
	// The payer finishes anyway: the order still needs the money and gets it.
	_, out, raw := d.call(person{}, "GET", "/api/payments/zarinpal/verify?Status=OK&Authority="+auth, "")
	if out["status"] != "success" || d.str(`SELECT payment_status::text FROM orders WHERE id=$1`, order) != "paid" {
		t.Fatal(raw)
	}
	d.takeAgain(first, next, order)
}

func TestDispatchReleasePaymentUnknown(t *testing.T) {
	d := dispatchEnv(t, db.DispatchOn)
	d.expiryOn()
	_, first, next, order := d.release(func(order string) {
		d.pendingPayment(order, "lost-"+order[:8], 70000)
		d.exec(`UPDATE payments SET unknown_since=now(), next_check_at=now() + interval '1 hour' WHERE order_id=$1`, order)
	})
	if s := d.str(`SELECT status || '/' || (unknown_since IS NOT NULL) FROM payments WHERE order_id=$1`, order); s != "pending/true" {
		t.Fatal(s)
	}
	d.exec(`UPDATE order_dispatch SET search_started_at=now() - interval '31 minutes' WHERE order_id=$1`, order)
	d.exec(`UPDATE orders SET created_at=now() - interval '31 minutes' WHERE id=$1`, order)
	expireUnmatched(context.Background())
	d.orderIs(order, "placed -")
	d.searchAgainNow(order)
	d.takeAgain(first, next, order)
}

// An order taken from the open list gets a row when given up; after pickup,
// giving up cancels as before.
func TestDispatchReleaseFromListAndAfterPickup(t *testing.T) {
	d := dispatchEnv(t, db.DispatchOff)
	cust, c := d.user("customer"), d.rider(300)
	order := d.place(cust)
	if code, _, raw := d.call(c, "POST", "/api/orders/"+order+"/accept", ""); code != 200 {
		t.Fatal(raw)
	}
	d.mode(db.DispatchOn)
	_, out, raw := d.call(c, "POST", "/api/orders/"+order+"/status", `{"status":"cancelled"}`)
	if out["released"] != true || d.statuses(order) != "released" {
		t.Fatal(raw, d.statuses(order))
	}
	d.tick()
	if d.offer(c) != "" {
		t.Fatal("asked again")
	}
	other := d.rider(500)
	later := d.place(cust)
	d.tick()
	offered := c
	if d.offer(other) != "" {
		offered = other
	}
	d.answer(offered, d.offer(offered), "accept")
	d.call(offered, "POST", "/api/orders/"+later+"/status", `{"status":"picked_up"}`)
	_, out, raw = d.call(offered, "POST", "/api/orders/"+later+"/status", `{"status":"cancelled"}`)
	if out["status"] != "cancelled" || d.str(`SELECT status::text FROM orders WHERE id=$1`, later) != "cancelled" {
		t.Fatal(raw)
	}
}

// Releasing races with the courier's own other requests and a second tap.
func TestDispatchReleaseRaces(t *testing.T) {
	d := dispatchEnv(t, db.DispatchOn)
	cust := d.user("customer")
	for range 10 {
		d.exec(`UPDATE courier_profiles SET is_online=false`)
		c := d.rider(300)
		order := d.place(cust)
		d.tick()
		d.answer(c, d.offer(c), "accept")
		var wg sync.WaitGroup
		for _, body := range []string{`{"status":"cancelled"}`, `{"status":"cancelled"}`, `{"status":"picked_up"}`} {
			wg.Add(1)
			go func() { defer wg.Done(); d.call(c, "POST", "/api/orders/"+order+"/status", body) }()
		}
		wg.Wait()
		switch s := d.str(`SELECT status::text || '/' || (courier_id IS NOT NULL) FROM orders WHERE id=$1`, order); s {
		case "placed/false", "cancelled/true":
		default:
			t.Fatal(s)
		}
		d.exec(`UPDATE orders SET status='cancelled' WHERE id=$1`, order)
	}
}

func TestDispatchShadowChangesNothing(t *testing.T) {
	d := dispatchEnv(t, db.DispatchShadow)
	cust, a, b := d.user("customer"), d.rider(300), d.rider(900)
	order := d.place(cust)
	d.tick()
	if d.offer(a) != "" || d.offer(b) != "" || len(d.pushed()) != 0 {
		t.Fatal("something was shown")
	}
	if s := d.statuses(order); s != "shadow" {
		t.Fatal(s)
	}
	_, got, _ := d.call(cust, "GET", "/api/orders/"+order, "")
	if got["dispatch"] != nil {
		t.Fatal("dispatch field in shadow mode")
	}
	if !strings.Contains(d.radar(b), order) {
		t.Fatal("hidden from the list")
	}
	if code, _, raw := d.call(b, "POST", "/api/orders/"+order+"/accept", ""); code != 200 {
		t.Fatal(raw)
	}
	_, out, _ := d.call(b, "POST", "/api/orders/"+order+"/status", `{"status":"cancelled"}`)
	if out["status"] != "cancelled" {
		t.Fatal("courier cancel changed in shadow mode: ", out)
	}
	// Switching on does not offer what was only shadowed.
	left := d.place(cust)
	d.mode(db.DispatchOn)
	d.tick()
	d.tick()
	if d.offer(a) != "" || !strings.Contains(d.radar(a), left) {
		t.Fatal("an order from before the switch is not open")
	}
}

func TestDispatchSwitchingOff(t *testing.T) {
	for _, to := range []string{db.DispatchOff, db.DispatchShadow} {
		d := dispatchEnv(t, db.DispatchOn)
		cust, a := d.user("customer"), d.rider(300)
		order, waiting := d.place(cust), ""
		d.tick()
		offer := d.offer(a)
		waiting = d.place(cust)
		d.mode(to)
		if d.offer(a) != "" || !strings.Contains(d.radar(a), waiting) {
			t.Fatal(to, ": not open at once")
		}
		d.tick()
		if s := d.statuses(order); s != "cancelled" {
			t.Fatal(to, " ", s)
		}
		for _, id := range []string{order, waiting} {
			if p := d.phase(id); p != "open mode_changed" {
				t.Fatal(to, " ", p)
			}
		}
		if code, res := d.answer(a, offer, "accept"); code != 409 || res["code"] != "offer_cancelled" {
			t.Fatal(to, code, res)
		}
		d.exec(`UPDATE orders SET status='cancelled' WHERE customer_id=$1`, cust.id)
	}
}

func TestDispatchFinishingCourierIsWaitedFor(t *testing.T) {
	d := dispatchEnv(t, db.DispatchOn)
	cust, busy := d.user("customer"), d.rider(100)
	other := d.user("customer")
	// On a trip that ends beside the pickup.
	d.exec(`UPDATE orders SET status='in_transit' WHERE id=$1`, d.order(other, busy, "matched", "cash"))
	d.exec(`UPDATE orders SET dest_lat=35.7, dest_lng=51.4 WHERE courier_id=$1`, busy.id)
	// Holding is off unless configured: the order opens at once.
	unheld := d.place(cust)
	d.tick()
	if d.phase(unheld) != "open no_courier" {
		t.Fatal("held with holding off: ", d.phase(unheld))
	}
	d.exec(`UPDATE dispatch_config SET hold_seconds=60`)
	order := d.place(cust)
	d.tick()
	if d.offer(busy) != "" {
		t.Fatal("offer while busy")
	}
	d.sound()
	held := func() int { return d.num(`SELECT held_s FROM order_dispatch WHERE order_id=$1`, order) }
	if d.phase(order) != "searching -" || held() != 5 {
		t.Fatal("not held: ", d.phase(order), held())
	}
	// Out of waiting time and nobody else: the order opens.
	d.exec(`UPDATE order_dispatch SET held_s=60, next_attempt_at=now() WHERE order_id=$1`, order)
	d.tick()
	if d.phase(order) != "open no_courier" {
		t.Fatal(d.phase(order))
	}
	// Held again, and offered as soon as the courier is free.
	second := d.place(cust)
	d.tick()
	d.exec(`UPDATE orders SET status='delivered', delivered_at=now() WHERE courier_id=$1`, busy.id)
	d.exec(`UPDATE order_dispatch SET next_attempt_at=now() WHERE order_id=$1`, second)
	d.tick()
	if d.offer(busy) == "" {
		t.Fatal("no offer once free: ", d.phase(second))
	}
}

func TestDispatchMetricsAndLearning(t *testing.T) {
	d := dispatchEnv(t, db.DispatchOn)
	cust, admin, c := d.user("customer"), d.user("admin"), d.rider(300)
	order := d.place(cust)
	d.tick()
	d.answer(c, d.offer(c), "accept")
	d.call(c, "POST", "/api/orders/"+order+"/status", `{"status":"picked_up"}`)
	if code, _, _ := d.call(c, "GET", "/api/admin/dispatch/metrics", ""); code != 403 {
		t.Fatal(code)
	}
	code, out, raw := d.call(admin, "GET", "/api/admin/dispatch/metrics?hours=1", "")
	if code != 200 || out["offers"].(map[string]any)["accepted"] != 1.0 || out["ticks"] == nil {
		t.Fatal(code, raw)
	}
	dispatchHousekeeping(context.Background())
	if n := d.num(`SELECT samples FROM dispatch_eta_factor WHERE tier='on_foot'`); n != 1 {
		t.Fatal("samples ", n)
	}
	// The raw leg is stored apart from the corrected ETA, so a learned factor
	// never feeds on itself.
	d.exec(`INSERT INTO dispatch_eta_factor (tier, factor, samples) VALUES ('on_foot', 2, 30)
		ON CONFLICT (tier) DO UPDATE SET factor=2, samples=30`)
	next := d.rider(300)
	corrected := d.place(cust)
	d.tick()
	if n := d.num(`SELECT count(*) FROM dispatch_offers WHERE order_id=$1 AND abs(eta_s - 2*eta_raw_s) <= 1 AND eta_raw_s > 0`, corrected); n != 1 {
		t.Fatal("corrected and raw time: ", d.statuses(corrected))
	}
	d.answer(next, d.offer(next), "decline")
	d.exec(`UPDATE orders SET status='cancelled' WHERE id=$1`, corrected)
	d.exec(`UPDATE courier_profiles SET is_online=false WHERE user_id=$1`, next.id)
	d.exec(`UPDATE dispatch_config SET value_weight=1`)
	d.exec(`UPDATE orders SET status='delivered', delivered_at=now() WHERE id=$1`, order)
	d.exec(`UPDATE dispatch_config SET learned_at=NULL`)
	dispatchHousekeeping(context.Background())
	if n := d.num(`SELECT count(*) FROM dispatch_values`); n == 0 {
		t.Fatal("no values learned")
	}
	c2 := d.rider(400)
	d.place(cust)
	d.tick()
	if d.offer(c2) == "" && d.offer(c) == "" {
		t.Fatal("no offer with a value signal")
	}
	d.exec(`UPDATE dispatch_offers SET offered_at=now() - interval '91 days' WHERE status='accepted'`)
	dispatchHousekeeping(context.Background())
	if n := d.num(`SELECT count(*) FROM dispatch_offers WHERE status='accepted'`); n != 0 {
		t.Fatal("old offers kept")
	}
}

// Off is the default and leaves answers as they were.
func TestDispatchOffModeAnswers(t *testing.T) {
	d := dispatchEnv(t, db.DispatchOff)
	cust, c := d.user("customer"), d.rider(300)
	order := d.place(cust)
	d.tick()
	if n := d.num(`SELECT count(*) FROM order_dispatch`); n != 0 {
		t.Fatal("a search in off mode")
	}
	_, _, raw := d.call(cust, "GET", "/api/orders/"+order, "")
	if strings.Contains(raw, `"dispatch"`) {
		t.Fatal(raw)
	}
	_, out, raw := d.call(c, "GET", "/api/courier/offer", "")
	if out["mode"] != "off" || out["offer"] != nil {
		t.Fatal(raw)
	}
	d.call(c, "POST", "/api/orders/"+order+"/accept", "")
	_, out, raw = d.call(c, "POST", "/api/orders/"+order+"/status", `{"status":"cancelled"}`)
	if out["status"] != "cancelled" || out["reason"] != "لغو توسط سفیر" || out["released"] != nil {
		t.Fatal(raw)
	}
}

func TestDispatchReleaseThenWeightDispute(t *testing.T) {
	d := dispatchEnv(t, db.DispatchOn)
	flag := func(c person, order string, kg int) (int, map[string]any) {
		code, out, _ := d.call(c, "POST", "/api/orders/"+order+"/dispute", fmt.Sprintf(`{"flaggedWeightKg":%d}`, kg))
		return code, out
	}
	decide := func(cust person, order, how string) {
		if code, _, raw := d.call(cust, "POST", "/api/orders/"+order+"/dispute/decision", `{"decision":"`+how+`"}`); code != 200 {
			t.Fatal(how, code, raw)
		}
	}
	for _, second := range []string{"accepted", "rejected"} {
		t.Run(second, func(t *testing.T) {
			var firstPrice float64
			cust, first, next, order := d.release(func(order string) {
				code, out := flag(d.holder, order, 3)
				if code != 201 {
					t.Fatal(code, out)
				}
				firstPrice = out["revisedPrice"].(float64)
				decide(d.sender, order, "accepted")
				if code, _ := flag(d.holder, order, 4); code != 409 {
					t.Fatalf("same courier again: %d", code)
				}
			})
			d.takeAgain(first, next, order)
			if _, got, raw := d.call(next, "GET", "/api/orders/"+order, ""); got["dispute"] != nil {
				t.Fatal("the next courier sees the earlier dispute: ", raw)
			}
			if _, got, raw := d.call(cust, "GET", "/api/orders/"+order, ""); got["dispute"] == nil {
				t.Fatal("the sender lost the dispute: ", raw)
			}
			code, out := flag(next, order, 5)
			if code != 201 || out["originalPrice"] != firstPrice || out["customerDecision"] != "pending" || out["flaggedBy"] != next.id {
				t.Fatal(code, out, firstPrice)
			}
			revised := out["revisedPrice"].(float64)
			// Repeating the report returns it unchanged; nobody else can replace it.
			if code, again := flag(next, order, 9); code == 201 || (code == 200 && again["revisedPrice"] != revised) {
				t.Fatal(code, again)
			}
			if code, _ := flag(first, order, 9); code != 403 {
				t.Fatalf("earlier courier: %d", code)
			}
			if got := d.str(`SELECT flagged_weight_kg::int || ' ' || revised_price::int || ' ' || customer_decision || ' ' || (decided_at IS NULL) || ' ' || order_status FROM weight_disputes WHERE order_id=$1`, order); got != fmt.Sprintf("5 %d pending true matched", int(revised)) {
				t.Fatal(got)
			}
			decide(cust, order, second)
			if second == "accepted" {
				d.orderIs(order, "matched "+next.id)
				if got := d.num(`SELECT final_price::int FROM orders WHERE id=$1`, order); got != int(revised) {
					t.Fatal(got, revised)
				}
			} else {
				d.orderIs(order, "cancelled "+next.id)
				if got := d.num(`SELECT final_price::int FROM orders WHERE id=$1`, order); got != int(firstPrice) {
					t.Fatal(got, firstPrice)
				}
			}
			if code, _ := flag(next, order, 6); code == 201 {
				t.Fatal("same courier got a second dispute")
			}
		})
		d.exec(`UPDATE courier_profiles SET is_online=false`)
	}
}

func TestDispatchReleaseCash(t *testing.T) {
	d := dispatchEnv(t, db.DispatchOn)
	_, first, next, order := d.release(func(order string) {
		if code, _, raw := d.call(d.sender, "POST", "/api/orders/"+order+"/payment", `{"paymentMethod":"cash"}`); code != 200 {
			t.Fatal(code, raw)
		}
	})
	if got := d.str(`SELECT payment_method::text || '/' || payment_status::text || '/' || paid_by FROM orders WHERE id=$1`, order); got != "cash/pending/sender" {
		t.Fatal(got)
	}
	d.takeAgain(first, next, order)
	for _, body := range []string{`{"status":"picked_up"}`, `{"status":"in_transit"}`, deliverBody} {
		if code, _, raw := d.call(next, "POST", "/api/orders/"+order+"/status", body); code != 200 {
			t.Fatal(body, code, raw)
		}
	}
	fare := d.num(`SELECT quoted_price::int FROM orders WHERE id=$1`, order)
	in, err := deliveryInput(context.Background(), &types.Order{ID: order, Tier: "on_foot"}, false)
	if err != nil {
		t.Fatal(err)
	}
	commission, payout := in.Split(fare)
	if got, want := d.str(`SELECT concat_ws(' ', status, payment_status, payment_method, COALESCE(final_price, quoted_price)::int, cash_collected::int, commission_amount::int, courier_payout::int) FROM orders WHERE id=$1`, order),
		fmt.Sprintf("delivered paid cash %d %d %d %d", fare, fare, commission, payout); got != want {
		t.Fatalf("%q, want %q", got, want)
	}
	// The courier holds the whole fare and so owes the commission.
	balance := `SELECT COALESCE((SELECT balance::int FROM wallets WHERE user_id=$1), 0)`
	if got := d.num(balance, next.id); got != -commission || commission <= 0 {
		t.Fatalf("balance %d, commission %d", got, commission)
	}
	if got := d.num(balance, first.id); got != 0 {
		t.Fatalf("the released courier's balance moved: %d", got)
	}
}

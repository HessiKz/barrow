package handlers

import (
	"net/http"
	"strconv"
	"sync"
	"testing"
	"time"

	"github.com/go-chi/chi/v5"
)

const orderJSON = `"tier":"on_foot","originAddress":"a","originLat":35.7,"originLng":51.4,"destAddress":"b","destLat":35.71,"destLng":51.41,"declaredWeightKg":1,"recipientName":"علی","recipientPhone":"09120000001"`

func ordering(t *testing.T) (*env, person) {
	e := setup(t)
	old := routeFn
	t.Cleanup(func() { routeFn = old })
	routeFn = func(_, _, _, _ float64) (int, int, error) { return 2000, 0, nil }
	r := chi.NewRouter()
	r.Post("/api/orders", CreateOrder)
	r.Get("/api/orders", ListOrders)
	r.Get("/api/orders/{id}", GetOrder)
	e.router = http.Handler(r)
	e.exec(`UPDATE app_settings SET value='0' WHERE key='max_order_distance_km'`)
	return e, e.user("customer")
}

func (e *env) orders(p person) int {
	return e.num(`SELECT count(*) FROM orders WHERE customer_id=$1`, p.id)
}

func TestExpectedPrice(t *testing.T) {
	e, cust := ordering(t)
	code, out, raw := e.call(cust, "POST", "/api/orders", `{`+orderJSON+`,"expectedPrice":1}`)
	price, _ := out["price"].(float64)
	if code != 409 || out["code"] != "price_changed" || price <= 1 || e.orders(cust) != 0 {
		t.Fatalf("%d %s", code, raw)
	}
	code, out, raw = e.call(cust, "POST", "/api/orders", `{`+orderJSON+`,"expectedPrice":`+itoa(int(price))+`}`)
	if code != 201 || out["quotedPrice"] != price {
		t.Fatalf("%d %s", code, raw)
	}
	// Today's web client sends neither field.
	if code, _, raw = e.call(cust, "POST", "/api/orders", `{`+orderJSON+`}`); code != 201 || e.orders(cust) != 2 {
		t.Fatalf("%d %s", code, raw)
	}
}

func TestOrderRetryReturnsTheSameOrder(t *testing.T) {
	e, cust := ordering(t)
	body := `{` + orderJSON + `,"requestId":"attempt-0001"}`
	code, first, raw := e.call(cust, "POST", "/api/orders", body)
	if code != 201 {
		t.Fatalf("%d %s", code, raw)
	}
	// The price has moved since, and the router is down: the order still stands.
	routeFn = func(_, _, _, _ float64) (int, int, error) { return 0, 0, http.ErrHandlerTimeout }
	code, again, raw := e.call(cust, "POST", "/api/orders", `{`+orderJSON+`,"requestId":"attempt-0001","expectedPrice":1}`)
	if code != 200 || again["id"] != first["id"] || e.orders(cust) != 1 {
		t.Fatalf("%d %s", code, raw)
	}
	routeFn = func(_, _, _, _ float64) (int, int, error) { return 2000, 0, nil }
	// Someone else may use the same value.
	other := e.user("customer")
	if code, out, raw := e.call(other, "POST", "/api/orders", body); code != 201 || out["id"] == first["id"] {
		t.Fatalf("%d %s", code, raw)
	}
	// Two sends at once make one order.
	var wg sync.WaitGroup
	ids := make([]any, 6)
	for i := range ids {
		wg.Add(1)
		go func() {
			defer wg.Done()
			_, out, _ := e.call(cust, "POST", "/api/orders", `{`+orderJSON+`,"requestId":"attempt-0002"}`)
			ids[i] = out["id"]
		}()
	}
	wg.Wait()
	for _, id := range ids {
		if id == nil || id != ids[0] {
			t.Fatal(ids)
		}
	}
	if e.orders(cust) != 2 {
		t.Fatal(e.orders(cust))
	}
	for _, bad := range []string{"short", "has space in it", "x';drop table orders;--"} {
		if code, out, raw := e.call(cust, "POST", "/api/orders", `{`+orderJSON+`,"requestId":"`+bad+`"}`); code != 400 || out["field"] != "requestId" {
			t.Errorf("%q: %d %s", bad, code, raw)
		}
	}
}

func TestSearchTimeLimitIsShown(t *testing.T) {
	e, cust := ordering(t)
	e.exec(`UPDATE app_settings SET value='20' WHERE key='max_courier_wait_min'`)
	t.Cleanup(func() { e.exec(`UPDATE app_settings SET value='30' WHERE key='max_courier_wait_min'`) })
	e.exec(`INSERT INTO app_settings (key, value) VALUES ('order_expiry_since', (now() - interval '1 hour')::text)
		ON CONFLICT (key) DO UPDATE SET value=EXCLUDED.value`)
	_, made, raw := e.call(cust, "POST", "/api/orders", `{`+orderJSON+`}`)
	id := made["id"].(string)
	check := func(label string, got map[string]any, shown bool) {
		t.Helper()
		if !shown {
			if got["searchWaitMinutes"] != nil || got["searchExpiresAt"] != nil {
				t.Errorf("%s: %v %v", label, got["searchWaitMinutes"], got["searchExpiresAt"])
			}
			return
		}
		at, _ := got["searchExpiresAt"].(string)
		expires, err := time.Parse(time.RFC3339, at)
		created, _ := time.Parse(time.RFC3339, got["createdAt"].(string))
		if got["searchWaitMinutes"] != float64(20) || err != nil || expires.Sub(created).Round(time.Second) != 20*time.Minute {
			t.Errorf("%s: %v %v created %v", label, got["searchWaitMinutes"], got["searchExpiresAt"], got["createdAt"])
		}
	}
	read := func() map[string]any {
		_, out, _ := e.call(cust, "GET", "/api/orders/"+id, "")
		return out
	}
	if made["searchExpiresAt"] == nil {
		t.Fatal(raw)
	}
	check("create", made, true)
	check("detail", read(), true)
	_, _, list := e.call(cust, "GET", "/api/orders", "")
	check("list", decodeRows(t, list)[0], true)

	// A courier looking at it is not told.
	cour := e.courier("on_foot", "approved")
	_, seen, _ := e.call(cour, "GET", "/api/orders/"+id, "")
	check("courier", seen, false)

	for label, change := range map[string]string{
		"paid":       `UPDATE orders SET payment_status='paid' WHERE id=$1`,
		"matched":    `UPDATE orders SET status='matched' WHERE id=$1`,
		"too old":    `UPDATE orders SET created_at=now() - interval '2 hours' WHERE id=$1`,
		"confirming": `INSERT INTO payments (order_id, authority, amount, unknown_since) VALUES ($1::uuid,'W-'||left($1::uuid::text,20),1000,now())`,
	} {
		check("before "+label, read(), true)
		e.exec(change, id)
		check(label, read(), false)
		e.exec(`DELETE FROM payments WHERE order_id=$1`, id)
		e.exec(`UPDATE orders SET payment_status='pending', status='placed', created_at=now() WHERE id=$1`, id)
	}
	e.exec(`UPDATE app_settings SET value='0' WHERE key='max_courier_wait_min'`)
	check("limit off", read(), false)
}

func itoa(n int) string { return strconv.Itoa(n) }

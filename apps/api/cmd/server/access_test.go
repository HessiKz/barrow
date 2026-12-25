package main

// Access control for every route the server registers. It runs only when
// TEST_ACCESS_DATABASE_URL points at a disposable database.

import (
	"context"
	"io"
	"net/http"
	"net/http/httptest"
	"os"
	"path/filepath"
	"sort"
	"strings"
	"testing"
	"time"

	"github.com/barrow/api/internal/db"
	"github.com/barrow/api/internal/testdb"
	"github.com/go-chi/chi/v5"
	"github.com/golang-jwt/jwt/v5"
	"github.com/jackc/pgx/v5/pgxpool"
)

type access int

const (
	public  access = iota // no session needed
	anyUser               // any signed-in account, own data only
	courier               // courier or admin
	onlyCourier
	admin
)

var routes = map[string]access{
	"GET /ping": public, "GET /api/health": public,
	"GET /api/auth/me": anyUser, "PUT /api/auth/profile": anyUser, "GET /api/auth/avatar": anyUser, "POST /api/auth/avatar": anyUser,
	"POST /api/auth/password-login": public, "PUT /api/auth/password": anyUser,
	"POST /api/otp/request": public, "POST /api/otp/verify": public,
	"GET /api/maps/search": public, "GET /api/maps/reverse": public, "GET /api/maps/direction": public,
	"GET /api/admin/live-locations": admin, "GET /api/admin/kyc": admin, "POST /api/admin/kyc/{userId}/decision": admin,
	"GET /api/admin/overview": admin, "GET /api/admin/orders": admin, "GET /api/admin/orders/{id}": admin,
	"POST /api/admin/orders/{id}/cancel": admin, "GET /api/admin/chats": admin, "GET /api/admin/couriers": admin,
	"GET /api/admin/couriers/{id}": admin, "GET /api/admin/customers": admin, "GET /api/admin/users": admin,
	"POST /api/admin/users/{id}/active": admin, "DELETE /api/admin/users/{id}": admin,
	"POST /api/admin/tickets/{id}/resolve": admin, "GET /api/admin/payments": admin, "GET /api/admin/wallets": admin,
	"GET /api/admin/wallets/{id}": admin, "GET /api/admin/disputes": admin, "POST /api/admin/disputes/{id}/decision": admin,
	"GET /api/admin/tickets": admin, "GET /api/admin/tickets/{id}": admin, "POST /api/admin/tickets/{id}/messages": admin,
	"POST /api/admin/tickets/{id}/status": admin, "GET /api/admin/pricing": admin, "POST /api/admin/pricing": admin,
	"GET /api/admin/commissions": admin, "POST /api/admin/commissions": admin, "GET /api/admin/notifications": admin,
	"POST /api/admin/notifications": admin, "GET /api/admin/terms": admin, "POST /api/admin/terms": admin,
	"GET /api/admin/settings": admin, "PUT /api/admin/settings": admin,
	"POST /api/orders/": anyUser, "GET /api/orders/": anyUser, "GET /api/orders/available": courier,
	"GET /api/orders/pricing": public, "GET /api/orders/{id}": anyUser, "GET /api/orders/{id}/messages": anyUser,
	"POST /api/orders/{id}/messages": anyUser, "GET /api/orders/{id}/photo/{party}": anyUser,
	"POST /api/orders/{id}/accept": courier, "POST /api/orders/{id}/status": anyUser,
	"POST /api/orders/{id}/dispute": anyUser, "POST /api/orders/{id}/dispute/decision": anyUser,
	"POST /api/orders/{id}/payment": anyUser,
	"GET /api/wallet":               anyUser, "GET /api/referral": anyUser, "GET /api/referral/check": public, "POST /api/referral": anyUser,
	"GET /api/transactions": anyUser, "GET /api/courier/orders": courier, "GET /api/courier/stats": courier,
	"GET /api/courier/profile": courier, "GET /api/courier/bank": courier, "PUT /api/courier/bank": courier,
	"POST /api/courier/payout": courier, "PUT /api/courier/availability": courier, "POST /api/courier/location": courier,
	"POST /api/courier/kyc/identity": onlyCourier, "POST /api/courier/kyc/upload": onlyCourier,
	"POST /api/courier/kyc/guardian-letter": onlyCourier, "POST /api/courier/kyc/submit": onlyCourier,
	"GET /api/courier/media/*": anyUser, "HEAD /api/courier/media/*": anyUser,
	"GET /api/courier/vehicles": courier, "POST /api/courier/vehicles": courier, "GET /api/courier/vehicles/{id}": courier,
	"PUT /api/courier/vehicles/{id}": courier, "DELETE /api/courier/vehicles/{id}": courier,
	"POST /api/courier/vehicles/{id}/activate": courier, "POST /api/courier/vehicles/{id}/photos": courier,
	"DELETE /api/courier/vehicles/{id}/photos/{photoId}": courier,
	"GET /api/courier/preferences":                       courier, "PUT /api/courier/preferences": courier,
	"GET /api/courier/offer": courier, "POST /api/courier/offers/{id}/accept": courier,
	"POST /api/courier/offers/{id}/decline": courier, "GET /api/admin/dispatch/metrics": admin,
	"GET /api/notifications": anyUser, "GET /api/notifications/unread": anyUser,
	"POST /api/notifications/read-all": anyUser, "POST /api/notifications/{id}/read": anyUser, "GET /api/tickets": anyUser, "POST /api/tickets": anyUser,
	"GET /api/tickets/{id}/messages": anyUser, "POST /api/tickets/{id}/messages": anyUser,
	"GET /api/terms": public, "GET /api/support": public, "POST /api/terms/accept": anyUser,
	"POST /api/payments/zarinpal/request": anyUser, "GET /api/payments/zarinpal/verify": public,
	"GET /api/sse/orders/{id}/location": anyUser,
	"GET /api/push/key":                 public, "POST /api/push/subscribe": anyUser, "DELETE /api/push/subscribe": anyUser,
	"POST /api/push/send": admin,
}

func TestEveryRoute(t *testing.T) {
	dsn := os.Getenv("TEST_ACCESS_DATABASE_URL")
	if dsn == "" {
		t.Skip("TEST_ACCESS_DATABASE_URL not set")
	}
	if err := testdb.Check(dsn); err != nil {
		t.Fatal(err)
	}
	ctx := context.Background()
	pool, err := pgxpool.New(ctx, dsn)
	if err != nil {
		t.Fatal(err)
	}
	defer pool.Close()
	exec := func(sql string, args ...any) {
		t.Helper()
		if _, err := pool.Exec(ctx, sql, args...); err != nil {
			t.Fatal(err)
		}
	}
	exec(`DROP SCHEMA public CASCADE; CREATE SCHEMA public`)
	files, _ := filepath.Glob("../../internal/migrations/*.up.sql")
	sort.Strings(files)
	for _, f := range files {
		sql, err := os.ReadFile(f)
		if err != nil {
			t.Fatal(err)
		}
		exec(string(sql))
	}
	db.Pool = pool
	defer func() { db.Pool = nil }()
	t.Setenv("JWT_SECRET", "access-test-secret")
	t.Setenv("UPLOAD_DIR", t.TempDir())
	t.Setenv("VAPID_PUBLIC_KEY", "")

	token := func(id, role string) string {
		s, err := jwt.NewWithClaims(jwt.SigningMethodHS256, jwt.MapClaims{
			"sub": id, "phone": "0900", "role": role, "exp": time.Now().Add(time.Hour).Unix(),
		}).SignedString([]byte("access-test-secret"))
		if err != nil {
			t.Fatal(err)
		}
		return s
	}
	user := func(n, role string) string {
		id := "00000000-0000-4000-8000-0000000000" + n
		exec(`INSERT INTO users (id, phone, role) VALUES ($1,$2,$3::user_role)`, id, "090100000"+n, role)
		return id
	}
	owner, stranger := user("01", "customer"), user("02", "customer")
	mine, theirs := user("03", "courier"), user("04", "courier")
	for _, c := range []string{mine, theirs} {
		exec(`INSERT INTO courier_profiles (user_id, tier, national_id_photo_url, selfie_photo_url, kyc_status)
			VALUES ($1,'on_foot','a','b','approved')`, c)
	}
	user("05", "admin")
	exec(`INSERT INTO pricing_rules (tier, base_fee, per_km_rate, set_by_admin_id) VALUES ('on_foot',1000,1000,$1)`, owner)
	var order, ticket, vehicle, photo string
	scan := func(dst *string, sql string, args ...any) {
		t.Helper()
		if err := pool.QueryRow(ctx, sql, args...).Scan(dst); err != nil {
			t.Fatal(err)
		}
	}
	scan(&order, `INSERT INTO orders (order_number, customer_id, courier_id, tier, origin_address, origin_lat, origin_lng,
		destination_address, dest_lat, dest_lng, parcel_description, declared_weight_kg, quoted_price, pricing_rule_id, status)
		SELECT '90000001',$1,$2,'on_foot','a',35,51,'b',35,51,'x',1,100000,id,'in_transit' FROM pricing_rules LIMIT 1 RETURNING id::text`, owner, mine)
	scan(&ticket, `INSERT INTO support_tickets (user_id, subject) VALUES ($1,'s') RETURNING id::text`, owner)
	scan(&vehicle, `INSERT INTO courier_vehicles (courier_id, tier, title, color, notes) VALUES ($1,'on_foot','t','c','n') RETURNING id::text`, mine)
	scan(&photo, `INSERT INTO courier_vehicle_photos (vehicle_id, url) VALUES ($1,'/x') RETURNING id::text`, vehicle)

	r := newRouter()
	call := func(method, path, tok, body string) int {
		req := httptest.NewRequest(method, path, strings.NewReader(body))
		if tok != "" {
			req.Header.Set("Authorization", "Bearer "+tok)
		}
		rec := httptest.NewRecorder()
		cctx, cancel := context.WithTimeout(ctx, 3*time.Second)
		defer cancel()
		limitBody(r).ServeHTTP(rec, req.WithContext(cctx))
		_, _ = io.Copy(io.Discard, rec.Body)
		return rec.Code
	}
	path := func(route string) string {
		id := order
		switch {
		case strings.Contains(route, "tickets"):
			id = ticket
		case strings.Contains(route, "vehicles"):
			id = vehicle
		case strings.Contains(route, "users"), strings.Contains(route, "couriers/"):
			id = mine
		}
		return strings.NewReplacer("{id}", id, "{userId}", mine, "{party}", "sender", "{photoId}", photo, "*", mine+"/national_id_1.jpg").Replace(route)
	}

	var seen []string
	if err := chi.Walk(r, func(method, route string, _ http.Handler, _ ...func(http.Handler) http.Handler) error {
		seen = append(seen, method+" "+route)
		return nil
	}); err != nil {
		t.Fatal(err)
	}
	sort.Strings(seen)
	if len(seen) != len(routes) {
		t.Errorf("router has %d routes, the table %d", len(seen), len(routes))
	}
	for _, key := range seen {
		class, ok := routes[key]
		if !ok {
			t.Errorf("route %s is not classified", key)
			continue
		}
		method, route, _ := strings.Cut(key, " ")
		p := path(route)
		if class == public {
			continue
		}
		if got := call(method, p, "", "{}"); got != 401 {
			t.Errorf("%s without a session: %d", key, got)
		}
		if got := call(method, p, token("00000000-0000-4000-8000-0000000000ff", "admin"), "{}"); got != 401 {
			t.Errorf("%s with a deleted account: %d", key, got)
		}
		wrong := map[access][]string{
			courier:     {token(owner, "customer")},
			onlyCourier: {token(owner, "customer"), token("00000000-0000-4000-8000-000000000005", "admin")},
			admin:       {token(owner, "customer"), token(mine, "courier"), token(owner, "admin")},
		}[class]
		for _, tok := range wrong {
			if got := call(method, p, tok, "{}"); got != 403 {
				t.Errorf("%s with the wrong role: %d", key, got)
			}
		}
	}

	// Another account's order, ticket, vehicle and documents.
	body := `{"status":"cancelled","message":"m","decision":"accept","paymentMethod":"cash","flaggedWeightKg":3,"title":"t","tier":"on_foot","orderId":"` + order + `","lat":35,"lng":51}`
	outsiders := map[string]string{"customer": token(stranger, "customer"), "courier": token(theirs, "courier")}
	for _, c := range []struct {
		method, route string
		who           []string
	}{
		{"GET", "/api/orders/{id}", []string{"customer", "courier"}},
		{"GET", "/api/orders/{id}/messages", []string{"customer", "courier"}},
		{"POST", "/api/orders/{id}/messages", []string{"customer", "courier"}},
		{"GET", "/api/orders/{id}/photo/{party}", []string{"customer", "courier"}},
		{"POST", "/api/orders/{id}/status", []string{"customer", "courier"}},
		{"POST", "/api/orders/{id}/dispute", []string{"customer", "courier"}},
		{"POST", "/api/orders/{id}/dispute/decision", []string{"customer", "courier"}},
		{"POST", "/api/orders/{id}/payment", []string{"customer", "courier"}},
		{"POST", "/api/payments/zarinpal/request", []string{"customer"}},
		{"GET", "/api/sse/orders/{id}/location", []string{"customer", "courier"}},
		{"GET", "/api/tickets/{id}/messages", []string{"customer", "courier"}},
		{"POST", "/api/tickets/{id}/messages", []string{"customer", "courier"}},
		{"GET", "/api/courier/vehicles/{id}", []string{"courier"}},
		{"PUT", "/api/courier/vehicles/{id}", []string{"courier"}},
		{"DELETE", "/api/courier/vehicles/{id}", []string{"courier"}},
		{"POST", "/api/courier/vehicles/{id}/activate", []string{"courier"}},
		{"POST", "/api/courier/vehicles/{id}/photos", []string{"courier"}},
		{"DELETE", "/api/courier/vehicles/{id}/photos/{photoId}", []string{"courier"}},
		{"POST", "/api/courier/location", []string{"courier"}},
		{"GET", "/api/courier/media/*", []string{"customer", "courier"}},
		{"HEAD", "/api/courier/media/*", []string{"customer", "courier"}},
	} {
		for _, who := range c.who {
			want := []int{403, 404}
			if c.route == "/api/payments/zarinpal/request" {
				// Refused before the order is read while the gateway is off.
				t.Setenv("ZARINPAL_MERCHANT_ID", "m")
				t.Setenv("ZARINPAL_LIVE", "false")
			}
			if got := call(c.method, path(c.route), outsiders[who], body); got != want[0] && got != want[1] {
				t.Errorf("%s %s as another %s: %d", c.method, c.route, who, got)
			}
		}
	}
	// Traversal out of the courier's own folder.
	for _, p := range []string{"/api/courier/media/" + theirs + "/../" + mine + "/x.jpg", "/api/courier/media/" + theirs + "/%2e%2e/" + mine + "/x.jpg"} {
		if got := call("GET", p, outsiders["courier"], ""); got == 200 {
			t.Errorf("traversal %s: %d", p, got)
		}
	}
	var state string
	scan(&state, `SELECT status::text||' '||COALESCE(payment_method::text,'-')||' '||(SELECT count(*) FROM order_messages)||' '||(SELECT count(*) FROM ticket_messages)||' '||(SELECT count(*) FROM courier_vehicle_photos) FROM orders WHERE id=$1`, order)
	if state != "in_transit - 0 0 1" {
		t.Errorf("an outsider changed something: %s", state)
	}
	t.Logf("%d routes checked", len(seen))
}

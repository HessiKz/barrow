package handlers

import (
	"context"
	"encoding/json"
	"net/http"
	"strconv"
	"strings"
	"testing"

	"github.com/barrow/api/internal/db"
	"github.com/go-chi/chi/v5"
)

func adminRouter() http.Handler {
	r := chi.NewRouter()
	r.Get("/overview", AdminOverview)
	r.Get("/orders", AdminListOrders)
	r.Get("/orders/{id}", AdminGetOrder)
	r.Get("/chats", AdminListChats)
	r.Get("/couriers", AdminListCouriers)
	r.Get("/customers", AdminListCustomers)
	r.Get("/users", AdminListUsers)
	r.Get("/payments", AdminListPayments)
	r.Get("/wallets", AdminListWallets)
	r.Get("/wallets/{id}", AdminWalletTxns)
	r.Get("/tickets", AdminListTickets)
	r.Get("/disputes", AdminListDisputes)
	r.Get("/notifications", AdminListNotifications)
	r.Get("/kyc", ListKYCQueue)
	r.Get("/live-locations", ListActiveCourierLocations)
	r.Put("/settings", AdminSaveSettings)
	r.Get("/support", GetSupportContact)
	r.Get("/terms", GetTerms)
	return r
}

// list fetches a list and returns the ids in order, and the total.
func (e *env) list(admin person, path, idKey string) ([]string, int) {
	e.t.Helper()
	code, body, raw := e.call(admin, "GET", path, "")
	if code != 200 {
		e.t.Fatalf("%s: %d %s", path, code, raw)
	}
	items, _ := body["items"].([]any)
	ids := []string{}
	for _, it := range items {
		id, _ := it.(map[string]any)[idKey].(string)
		ids = append(ids, id)
	}
	total, ok := body["total"].(float64)
	if !ok {
		e.t.Fatalf("%s: no total in %s", path, raw)
	}
	return ids, int(total)
}

func TestAdminListsPageSortAndFilter(t *testing.T) {
	e := setup(t)
	e.router = adminRouter()
	admin := e.user("admin")
	cust, cour := e.user("customer"), e.courier("two_wheel", "approved")
	e.exec(`UPDATE users SET full_name='Zed_Page One' WHERE id=$1`, cust.id)
	var orders []string
	for i, price := range []int{30000, 10000, 20000} {
		id := e.order(cust, cour, "placed", "cash")
		e.exec(`UPDATE orders SET quoted_price=$2, created_at=$3::timestamptz WHERE id=$1`, id, price,
			[]string{"2025-03-01T21:00:00Z", "2025-03-02T10:00:00Z", "2025-03-05T10:00:00Z"}[i])
		orders = append(orders, id)
	}
	q := "/orders?q=Zed_Page"
	check := func(path string, total int, want ...string) {
		t.Helper()
		ids, n := e.list(admin, path, "id")
		if n != total || strings.Join(ids, " ") != strings.Join(want, " ") {
			t.Errorf("%s: total %d ids %v, want %d %v", path, n, ids, total, want)
		}
	}
	check(q, 3, orders[2], orders[1], orders[0]) // the old order: newest first
	check(q+"&pageSize=2", 3, orders[2], orders[1])
	check(q+"&pageSize=2&page=2", 3, orders[0])
	check(q+"&page=9", 3)
	check(q+"&sort=price&order=asc", 3, orders[1], orders[2], orders[0])
	// 21:00 UTC on 1 March is already 2 March in Tehran.
	check(q+"&from=2025-03-02&to=2025-03-02", 2, orders[1], orders[0])
	check(q+"&status=cancelled", 0)
	check(q+"&status=active&tier=on_foot&pageSize=1", 3, orders[2])
	check(q+"&courier=none", 0)
	check("/orders?q=Zed%25Page", 0) // % is text, not a wildcard

	for _, bad := range []string{"sort=price%3Bdrop", "sort=id", "order=up", "page=0", "page=x", "pageSize=201", "from=yesterday", "to=2025-13-01"} {
		code, body, raw := e.call(admin, "GET", "/orders?"+bad, "")
		if field, _, _ := strings.Cut(bad, "="); code != 400 || body["field"] != field {
			t.Errorf("%s: %d %s", bad, code, raw)
		}
	}

	// Every list answers with a total, honours pageSize and accepts its sorts.
	ticket := e.str(`INSERT INTO support_tickets (user_id, subject, kind) VALUES ($1,'Zed_Page ticket','support') RETURNING id::text`, cust.id)
	e.exec(`INSERT INTO order_messages (order_id, sender_id, sender_role, message) VALUES ($1,$2,'customer','hi')`, orders[0], cust.id)
	e.exec(`INSERT INTO weight_disputes (order_id, flagged_by, original_weight_kg, flagged_weight_kg, original_price, revised_price) VALUES ($1,$2,1,2,100,200)`, orders[0], cour.id)
	e.exec(`INSERT INTO payments (order_id, authority, amount) VALUES ($1,'Zed_Page-A',30000)`, orders[0])
	wallet := e.str(`INSERT INTO wallets (user_id, balance) VALUES ($1,5000) RETURNING id::text`, cust.id)
	e.exec(`INSERT INTO wallet_transactions (wallet_id, type, amount, description) VALUES ($1,'credit',5000,'a'),($1,'debit',-1,'b')`, wallet)
	e.exec(`INSERT INTO notifications (category, target_audience, title, message, sent_by) VALUES ('operational','all','Zed_Page note','m',$1)`, admin.id)

	for path, sorts := range map[string]string{
		"/orders?": "createdAt orderNumber price status", "/chats?": "lastAt messageCount",
		"/couriers?": "createdAt name rating totalTrips earnings", "/customers?": "createdAt name orderCount spent",
		"/users?": "createdAt name role", "/payments?": "createdAt amount status",
		"/wallets?": "balance createdAt name txnCount", "/wallets/" + cust.id + "?": "createdAt amount",
		"/tickets?": "updatedAt createdAt status", "/disputes?": "createdAt revisedPrice status",
		"/notifications?": "sentAt title", "/kyc?": "updatedAt name",
	} {
		for _, sort := range strings.Fields(sorts) {
			for _, dir := range []string{"asc", "desc"} {
				code, body, raw := e.call(admin, "GET", path+"pageSize=1&sort="+sort+"&order="+dir+"&from=2000-01-01&to=2099-01-01", "")
				items, _ := body["items"].([]any)
				if code != 200 || len(items) > 1 || body["total"] == nil || body["pageSize"] != float64(1) || body["page"] != float64(1) {
					t.Errorf("%s %s %s: %d %.200s", path, sort, dir, code, raw)
				}
			}
		}
		if code, _, _ := e.call(admin, "GET", path+"sort=nope", ""); code != 400 {
			t.Errorf("%s accepts any sort: %d", path, code)
		}
	}

	one := func(path, key string, want int) {
		t.Helper()
		if _, n := e.list(admin, path, key); n != want {
			t.Errorf("%s: total %d, want %d", path, n, want)
		}
	}
	one("/chats?q=Zed_Page&status=active", "orderId", 1)
	one("/customers?q=Zed_Page", "id", 1)
	one("/users?q=Zed_Page&role=customer&status=active", "id", 1)
	one("/users?q=Zed_Page&status=inactive", "id", 0)
	one("/couriers?q="+cour.phone+"&tier=two_wheel&status=approved&online=offline", "userId", 1)
	one("/couriers?q="+cour.phone+"&online=online", "userId", 0)
	one("/payments?q=Zed_Page&method=online", "id", 1)
	one("/payments?q=Zed_Page&method=online&check=pending", "id", 0)
	one("/payments?q=Zed_Page&method=cash", "id", 2) // the orders with no gateway payment
	one("/wallets?q=Zed_Page", "walletId", 1)
	one("/wallets/"+cust.id+"?type=debit", "id", 1)
	one("/tickets?q=Zed_Page&status=open&kind=support", "id", 1)
	one("/tickets?q=Zed_Page&status=closed", "id", 0)
	one("/disputes?q=Zed_Page&status=pending", "id", 1)
	one("/notifications?q=Zed_Page&category=operational&audience=all", "id", 1)
	one("/kyc?q="+cour.phone+"&status=approved&tier=two_wheel", "userId", 1)
	if _, body, raw := e.call(admin, "GET", "/kyc", ""); body["pendingCount"] == nil {
		t.Error(raw)
	}
	_ = ticket
}

func TestAdminOrderDetailMoney(t *testing.T) {
	e := setup(t)
	e.router = adminRouter()
	admin, cust, cour := e.user("admin"), e.user("customer"), e.courier("on_foot", "approved")
	id := e.order(cust, cour, "in_transit", "online")
	_, body, raw := e.call(admin, "GET", "/orders/"+id, "")
	for _, key := range []string{"commissionAmount", "courierPayout", "paidAmount", "cashCollected"} {
		if v, ok := body[key]; !ok || v != nil {
			t.Fatalf("%s should be null: %s", key, raw)
		}
	}
	if body["amountDue"] != float64(100000) || len(body["payments"].([]any)) != 0 {
		t.Fatal(raw)
	}
	e.exec(`UPDATE orders SET status='delivered', commission_amount=15000, courier_payout=100000, paid_amount=100000, payment_status='paid' WHERE id=$1`, id)
	insert := func(n int, status string, extra string) {
		e.exec(`INSERT INTO payments (order_id, authority, amount, status, created_at) VALUES ($1,$2,100000,$3, now() - make_interval(mins => $4))`,
			id, id[:13]+strconv.Itoa(n), status, n)
		if extra != "" {
			e.exec(`UPDATE payments SET `+extra+` WHERE authority=$1`, id[:13]+strconv.Itoa(n))
		}
	}
	insert(1, "pending", "unknown_since=now(), next_check_at=now(), check_attempts=2")
	insert(2, "pending", "unknown_since=now(), check_attempts=12")
	insert(3, "cancelled", "verified_at=now()")
	insert(4, "verified", "")
	_, body, raw = e.call(admin, "GET", "/orders/"+id, "")
	if body["commissionAmount"] != float64(15000) || body["courierPayout"] != float64(100000) ||
		body["paidAmount"] != float64(100000) || body["amountDue"] != float64(0) {
		t.Fatal(raw)
	}
	var states []string
	for _, p := range body["payments"].([]any) {
		states = append(states, p.(map[string]any)["state"].(string))
	}
	if got := strings.Join(states, " "); got != "checking check_exhausted captured_extra verified" {
		t.Fatal(got)
	}
}

func TestAdminOverviewCounts(t *testing.T) {
	e := setup(t)
	e.router = adminRouter()
	admin, cust := e.user("admin"), e.user("customer")
	read := func() (int, int, map[string]any) {
		_, body, raw := e.call(admin, "GET", "/overview", "")
		kinds, ok := body["openTicketsByKind"].(map[string]any)
		if !ok || body["ordersWithoutCourier"] == nil || body["paymentsUnderCheck"] == nil {
			t.Fatal(raw)
		}
		return int(body["ordersWithoutCourier"].(float64)), int(body["paymentsUnderCheck"].(float64)), kinds
	}
	orders, checks, kinds := read()
	id := e.order(cust, person{}, "placed", "online")
	e.pendingPayment(id, "OV-"+id, 100000)
	e.exec(`UPDATE payments SET unknown_since=now() WHERE order_id=$1`, id)
	e.exec(`INSERT INTO support_tickets (user_id, subject, kind, status) VALUES ($1,'x','refund','open'),($1,'y','refund','closed')`, cust.id)
	o2, c2, k2 := read()
	if o2 != orders+1 || c2 != checks+1 || k2["refund"].(float64) != kinds["refund"].(float64)+1 {
		t.Fatal(orders, o2, checks, c2, kinds, k2)
	}
	for _, k := range []string{"support", "phone_change", "payout", "refund", "payment_check"} {
		if _, ok := k2[k]; !ok {
			t.Fatal("missing kind", k)
		}
	}
}

func TestLiveLocationsUsePresenceRule(t *testing.T) {
	e := setup(t)
	e.router = adminRouter()
	admin := e.user("admin")
	here, gone := e.courier("hand_cart", "approved"), e.courier("on_foot", "approved")
	e.exec(`UPDATE users SET full_name='Sara' WHERE id=$1`, here.id)
	for id, seen := range map[string]string{here.id: "10 seconds", gone.id: "10 minutes"} {
		e.exec(`UPDATE courier_profiles SET is_online=true, updated_at=now(), last_seen_at=now() - $2::interval,
			current_location=ST_SetSRID(ST_MakePoint(51.4,35.7),4326)::geography WHERE user_id=$1`, id, seen)
	}
	_, _, raw := e.call(admin, "GET", "/live-locations", "")
	rows := decodeRows(t, raw)
	got := map[string]map[string]any{}
	for _, r := range rows {
		got[r["courierId"].(string)] = r
	}
	h, g := got[here.id], got[gone.id]
	if h["name"] != "Sara" || h["tier"] != "hand_cart" || h["isOnline"] != true || h["lastSeenAt"] == nil {
		t.Fatal(h)
	}
	if g["isOnline"] != false || g["name"] != gone.phone {
		t.Fatal(g)
	}
}

func TestSupportContactSetting(t *testing.T) {
	e := setup(t)
	e.router = adminRouter()
	admin := e.user("admin")
	e.exec(`DELETE FROM app_settings WHERE key IN ('support_phone','support_hours')`)
	read := func() string {
		code, _, raw := e.call(person{}, "GET", "/support", "")
		if code != 200 {
			t.Fatal(code, raw)
		}
		return strings.TrimSpace(raw)
	}
	if got := read(); got != `{"hours":"","phone":""}` {
		t.Fatal(got)
	}
	for _, bad := range []string{`"support_phone":"12"`, `"support_phone":"call us"`, `"support_phone":"+982191000000"`,
		`"support_hours":"a\nb"`, `"support_hours":"` + strings.Repeat("x", 101) + `"`} {
		if code, _, raw := e.call(admin, "PUT", "/settings", "{"+bad+"}"); code != 400 {
			t.Errorf("%s: %d %s", bad, code, raw)
		}
	}
	if code, _, raw := e.call(admin, "PUT", "/settings", `{"support_phone":"۰۲۱-۱۲۳۴ ۵۶۷۸","support_hours":" شنبه تا چهارشنبه ۹ تا ۱۷ "}`); code != 200 {
		t.Fatal(raw)
	}
	if got := read(); got != `{"hours":"شنبه تا چهارشنبه ۹ تا ۱۷","phone":"02112345678"}` {
		t.Fatal(got)
	}
	if code, _, raw := e.call(admin, "PUT", "/settings", `{"support_phone":"","support_hours":""}`); code != 200 || read() != `{"hours":"","phone":""}` {
		t.Fatal(code, raw, read())
	}
}

func TestPublicTermsHideTheAuthor(t *testing.T) {
	e := setup(t)
	e.router = adminRouter()
	admin := e.user("admin")
	if err := db.PublishTermsVersion(context.Background(), testPool, "courier", "9.1", "line one\nline two", admin.id); err != nil {
		t.Fatal(err)
	}
	code, body, raw := e.call(person{}, "GET", "/terms?role=courier", "")
	if code != 200 || body["version"] != "9.1" || body["publishedAt"] == nil || body["content"] != "line one\nline two" {
		t.Fatal(raw)
	}
	if strings.Contains(raw, admin.id) {
		t.Fatal("the publishing admin is public: " + raw)
	}
}

func decodeRows(t *testing.T, raw string) (rows []map[string]any) {
	t.Helper()
	if err := json.Unmarshal([]byte(raw), &rows); err != nil {
		t.Fatal(err, raw)
	}
	return rows
}

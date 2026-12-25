package handlers

// Integration tests. They run only when TEST_DATABASE_URL points at a
// disposable database; the schema in it is dropped and rebuilt.

import (
	"context"
	"encoding/json"
	"io"
	"net/http"
	"net/http/httptest"
	"os"
	"path/filepath"
	"sort"
	"strconv"
	"strings"
	"sync"
	"sync/atomic"
	"testing"
	"time"

	"github.com/barrow/api/internal/db"
	"github.com/barrow/api/internal/services/otp"
	"github.com/barrow/api/internal/testdb"
	"github.com/go-chi/chi/v5"
	"github.com/golang-jwt/jwt/v5"
	"github.com/jackc/pgx/v5/pgxpool"
)

var (
	testPoolOnce sync.Once
	testPool     *pgxpool.Pool
	phoneSeq     atomic.Int64
)

func migrateFresh(t *testing.T, pool *pgxpool.Pool) {
	t.Helper()
	ctx := context.Background()
	exec := func(sql string) {
		if _, err := pool.Exec(ctx, sql); err != nil {
			t.Fatalf("migrate: %v", err)
		}
	}
	exec(`DROP SCHEMA public CASCADE; CREATE SCHEMA public`)
	files, err := filepath.Glob("../migrations/*.up.sql")
	if err != nil || len(files) == 0 {
		t.Fatal("no migrations found")
	}
	sort.Strings(files)
	for _, f := range files {
		sql, err := os.ReadFile(f)
		if err != nil {
			t.Fatal(err)
		}
		if _, err := pool.Exec(ctx, string(sql)); err != nil {
			t.Fatalf("migration %s: %v", f, err)
		}
	}
	// Pricing and commission rules for every tier.
	exec(`INSERT INTO users (phone, role) VALUES ('09990000000','admin')`)
	exec(`INSERT INTO pricing_rules (tier, base_fee, per_km_rate, set_by_admin_id)
		SELECT t::courier_tier, 50000, 10000, (SELECT id FROM users LIMIT 1)
		FROM unnest(ARRAY['on_foot','two_wheel','hand_cart','four_wheel']) t
		WHERE NOT EXISTS (SELECT 1 FROM pricing_rules p WHERE p.tier=t::courier_tier)`)
}

type env struct {
	t      *testing.T
	pool   *pgxpool.Pool
	router http.Handler
}

func setup(t *testing.T) *env {
	t.Helper()
	dsn := os.Getenv("TEST_DATABASE_URL")
	if dsn == "" {
		t.Skip("TEST_DATABASE_URL not set")
	}
	if err := testdb.Check(dsn); err != nil {
		t.Fatal(err)
	}
	testPoolOnce.Do(func() {
		cfg, err := pgxpool.ParseConfig(dsn)
		if err != nil {
			t.Fatal(err)
		}
		cfg.MaxConns = 16
		p, err := pgxpool.NewWithConfig(context.Background(), cfg)
		if err != nil {
			t.Fatal(err)
		}
		migrateFresh(t, p)
		testPool = p
	})
	db.Pool = testPool
	oldStore := otp.DefaultStore
	otp.DefaultStore = db.OTPStore{Pool: testPool}
	t.Cleanup(func() {
		background.Wait()
		db.Pool = nil
		otp.DefaultStore = oldStore
	})
	t.Setenv("JWT_SECRET", "test-secret-not-for-production")
	t.Setenv("BARROW_ENV", "staging")
	t.Setenv("VAPID_PUBLIC_KEY", "")

	r := chi.NewRouter()
	r.Post("/api/orders", CreateOrder)
	r.Get("/api/orders/available", ListAvailableOrders)
	r.Get("/api/orders/{id}", GetOrder)
	r.Post("/api/orders/{id}/accept", AcceptOrder)
	r.Post("/api/orders/{id}/status", UpdateOrderStatus)
	r.Post("/api/orders/{id}/dispute", CreateDispute)
	r.Post("/api/orders/{id}/dispute/decision", ResolveDispute)
	r.Post("/api/orders/{id}/payment", ChooseOrderPayment)
	r.Get("/api/payments/zarinpal/verify", ZarinpalVerify)
	r.Post("/api/otp/request", RequestOTP)
	r.Post("/api/otp/verify", VerifyOTP)
	r.Post("/api/courier/kyc/submit", SubmitCourierKYC)
	r.Post("/api/courier/payout", RequestPayout)
	r.Get("/api/notifications", ListNotifications)
	r.Get("/api/tickets", ListTickets)
	r.Post("/api/tickets", CreateTicket)
	r.Get("/api/tickets/{id}/messages", TicketMessages)
	r.Post("/api/tickets/{id}/messages", TicketMessages)
	r.Post("/api/admin/tickets/{id}/resolve", AdminResolveTicket)
	r.Post("/api/admin/kyc/{userId}/decision", DecideKYC)
	r.Post("/api/payments/zarinpal/request", ZarinpalRequest)
	r.Get("/api/sse/orders/{id}/location", OrderLocationSSE)
	r.Post("/api/push/subscribe", PushSubscribe)
	r.Post("/api/push/send", PushSend)
	return &env{t: t, pool: testPool, router: r}
}

type person struct{ id, phone, role, token string }

func (e *env) exec(sql string, args ...any) {
	e.t.Helper()
	if _, err := e.pool.Exec(context.Background(), sql, args...); err != nil {
		e.t.Fatal(err)
	}
}

func (e *env) str(sql string, args ...any) string {
	e.t.Helper()
	var s string
	if err := e.pool.QueryRow(context.Background(), sql, args...).Scan(&s); err != nil {
		e.t.Fatalf("%s: %v", sql, err)
	}
	return s
}

func (e *env) num(sql string, args ...any) int {
	e.t.Helper()
	var n int
	if err := e.pool.QueryRow(context.Background(), sql, args...).Scan(&n); err != nil {
		e.t.Fatalf("%s: %v", sql, err)
	}
	return n
}

func (e *env) user(role string) person {
	e.t.Helper()
	n := 10000000 + phoneSeq.Add(1)
	p := person{role: role, phone: "091" + strconv.Itoa(int(n))}
	p.id = e.str(`INSERT INTO users (phone, role) VALUES ($1,$2::user_role) RETURNING id::text`, p.phone, role)
	tok, err := jwt.NewWithClaims(jwt.SigningMethodHS256, jwt.MapClaims{
		"sub": p.id, "phone": p.phone, "role": role, "exp": time.Now().Add(time.Hour).Unix(),
	}).SignedString([]byte("test-secret-not-for-production"))
	if err != nil {
		e.t.Fatal(err)
	}
	p.token = tok
	return p
}

func (e *env) courier(tier, kyc string) person {
	p := e.user("courier")
	e.exec(`INSERT INTO courier_profiles (user_id, tier, national_id_photo_url, selfie_photo_url, national_id_back_url,
		birth_cert_photo_url, liveness_video_url, vehicle_photo_url, national_id_number, kyc_status)
		VALUES ($1,$2::courier_tier,'/a.jpg','/b.jpg','/c.jpg','/d.jpg','/e.webm','/f.jpg','0013542419',$3::kyc_status)`, p.id, tier, kyc)
	return p
}

// order creates an on-foot order in the given state.
func (e *env) order(customer, courier person, status, method string) string {
	return e.str(`INSERT INTO orders (order_number, customer_id, courier_id, tier, origin_address, origin_lat, origin_lng,
		destination_address, dest_lat, dest_lng, parcel_description, declared_weight_kg, quoted_price, pricing_rule_id, status, payment_method)
		VALUES ($1,$2,NULLIF($3,'')::uuid,'on_foot','a',35.7,51.4,'b',35.71,51.41,'x',1,100000,
		(SELECT id FROM pricing_rules WHERE tier='on_foot' AND is_active LIMIT 1),$4::order_status,NULLIF($5,'')::payment_method)
		RETURNING id::text`, db.RandomOrderNumber(), customer.id, courier.id, status, method)
}

func (e *env) call(p person, method, path, body string, header ...string) (int, map[string]any, string) {
	e.t.Helper()
	req := httptest.NewRequest(method, path, strings.NewReader(body))
	if p.token != "" {
		req.Header.Set("Authorization", "Bearer "+p.token)
	}
	rec := httptest.NewRecorder()
	e.router.ServeHTTP(rec, req)
	out := map[string]any{}
	_ = json.Unmarshal(rec.Body.Bytes(), &out)
	return rec.Code, out, rec.Body.String()
}

func (e *env) balance(p person) int {
	return e.num(`SELECT COALESCE((SELECT balance::int FROM wallets WHERE user_id=$1),0)`, p.id)
}

func (e *env) commission(fare int) int {
	rule := e.num(`SELECT COALESCE((SELECT commission_value::int FROM commission_rules WHERE tier='on_foot' AND is_active LIMIT 1),15)`)
	return fare * rule / 100
}

// gateway is a fake ZarinPal that counts verify calls.
func (e *env) gateway() *atomic.Int32 {
	var calls atomic.Int32
	srv := httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		calls.Add(1)
		_, _ = io.WriteString(w, `{"data":{"code":100,"ref_id":777}}`)
	}))
	e.t.Cleanup(srv.Close)
	e.t.Setenv("ZARINPAL_API_BASE", srv.URL)
	e.t.Setenv("ZARINPAL_MERCHANT_ID", "test")
	e.t.Setenv("ZARINPAL_LIVE", "false")
	return &calls
}

func (e *env) pendingPayment(order, authority string, amount int) {
	e.exec(`INSERT INTO payments (order_id, authority, amount) VALUES ($1,$2,$3)`, order, authority, amount)
	e.exec(`UPDATE orders SET payment_method='online', payment_ref_id=$2 WHERE id=$1`, order, authority)
}

const deliverBody = `{"status":"delivered"}`
const deliverCash = `{"status":"delivered","cashCollected":true}`

func TestUnpaidDeliveryIsRefused(t *testing.T) {
	e := setup(t)
	cust, cour := e.user("customer"), e.courier("on_foot", "approved")
	for _, method := range []string{"online", ""} {
		id := e.order(cust, cour, "in_transit", method)
		code, body, raw := e.call(cour, "POST", "/api/orders/"+id+"/status", deliverBody)
		if code != 409 || body["code"] != "payment_required" || body["amountDue"] != float64(100000) {
			t.Fatalf("method %q: %d %s", method, code, raw)
		}
		if got := e.str(`SELECT status::text FROM orders WHERE id=$1`, id); got != "in_transit" {
			t.Fatalf("status %s", got)
		}
	}
	if e.balance(cour) != 0 {
		t.Fatalf("courier was credited: %d", e.balance(cour))
	}
	id := e.order(cust, cour, "in_transit", "online")
	admin := e.user("admin")
	if code, _, raw := e.call(admin, "POST", "/api/orders/"+id+"/status", deliverCash); code != 403 {
		t.Fatalf("admin cash confirmation: %d %s", code, raw)
	}
}

func TestCashDeliveryChargesCommissionOnce(t *testing.T) {
	e := setup(t)
	cust := e.user("customer")
	for _, tc := range []struct{ method, body string }{{"cash", deliverBody}, {"online", deliverCash}} {
		cour := e.courier("on_foot", "approved")
		id := e.order(cust, cour, "in_transit", tc.method)
		e.exec(`INSERT INTO payments (order_id, authority, amount) VALUES ($1,$2,100000)`, id, "pend-"+id)
		var wg sync.WaitGroup
		codes := make(chan int, 8)
		for i := 0; i < 8; i++ {
			wg.Add(1)
			go func() {
				defer wg.Done()
				code, _, _ := e.call(cour, "POST", "/api/orders/"+id+"/status", tc.body)
				codes <- code
			}()
		}
		wg.Wait()
		close(codes)
		for c := range codes {
			if c != 200 {
				t.Fatalf("code %d", c)
			}
		}
		if got := e.str(`SELECT status::text||' '||payment_status::text||' '||payment_method::text||' '||cash_collected FROM orders WHERE id=$1`, id); got != "delivered paid cash 100000" {
			t.Fatalf("order: %s", got)
		}
		if got, want := e.balance(cour), -e.commission(100000); got != want {
			t.Fatalf("balance %d want %d", got, want)
		}
		if n := e.num(`SELECT count(*) FROM wallet_transactions WHERE order_id=$1`, id); n != 1 {
			t.Fatalf("%d wallet movements", n)
		}
		if got := e.str(`SELECT status FROM payments WHERE order_id=$1`, id); got != "cancelled" {
			t.Fatalf("pending payment left %s", got)
		}
	}
}

func TestNoGatewayVerifyAfterCashOrCancel(t *testing.T) {
	e := setup(t)
	calls := e.gateway()
	cust, cour := e.user("customer"), e.courier("on_foot", "approved")

	delivered := e.order(cust, cour, "in_transit", "online")
	e.pendingPayment(delivered, "A-cash-"+delivered[:8], 100000)
	e.call(cour, "POST", "/api/orders/"+delivered+"/status", deliverCash)

	chosen := e.order(cust, cour, "matched", "online")
	e.pendingPayment(chosen, "A-choose-"+chosen[:8], 100000)
	if code, _, raw := e.call(cust, "POST", "/api/orders/"+chosen+"/payment", `{"paymentMethod":"cash"}`); code != 200 {
		t.Fatal(raw)
	}
	cancelled := e.order(cust, cour, "matched", "online")
	e.pendingPayment(cancelled, "A-cancel-"+cancelled[:8], 100000)
	if code, _, raw := e.call(cust, "POST", "/api/orders/"+cancelled+"/status", `{"status":"cancelled"}`); code != 200 {
		t.Fatal(raw)
	}
	for _, a := range []string{"A-cash-" + delivered[:8], "A-choose-" + chosen[:8], "A-cancel-" + cancelled[:8]} {
		_, body, raw := e.call(person{}, "GET", "/api/payments/zarinpal/verify?Status=OK&Authority="+a, "")
		if body["status"] != "cancelled" {
			t.Fatalf("%s: %s", a, raw)
		}
	}
	if calls.Load() != 0 {
		t.Fatalf("gateway was asked to verify %d times", calls.Load())
	}
}

func TestPaidOnlineThenPriceRaised(t *testing.T) {
	e := setup(t)
	calls := e.gateway()
	cust, cour := e.user("customer"), e.courier("on_foot", "approved")
	id := e.order(cust, cour, "picked_up", "online")
	e.pendingPayment(id, "A-raise-"+id[:8], 100000)
	url := "/api/payments/zarinpal/verify?Status=OK&Authority=A-raise-" + id[:8]
	for i := 0; i < 2; i++ {
		if _, body, raw := e.call(person{}, "GET", url, ""); body["status"] != "success" {
			t.Fatal(raw)
		}
	}
	if calls.Load() != 1 {
		t.Fatalf("verify calls %d", calls.Load())
	}
	e.exec(`UPDATE orders SET final_price=130000, status='in_transit' WHERE id=$1`, id)
	_, body, raw := e.call(cust, "GET", "/api/orders/"+id, "")
	if body["amountDue"] != float64(30000) {
		t.Fatalf("amountDue: %s", raw)
	}
	code, body, raw := e.call(cour, "POST", "/api/orders/"+id+"/status", deliverBody)
	if code != 409 || body["amountDue"] != float64(30000) {
		t.Fatalf("%d %s", code, raw)
	}
	if code, _, raw = e.call(cour, "POST", "/api/orders/"+id+"/status", deliverCash); code != 200 {
		t.Fatal(raw)
	}
	if got, want := e.balance(cour), 130000-e.commission(130000)-30000; got != want {
		t.Fatalf("balance %d want %d", got, want)
	}
	if got := e.str(`SELECT payment_method::text FROM orders WHERE id=$1`, id); got != "online" {
		t.Fatalf("method %s", got)
	}
}

func TestCancellingPaidOrderQueuesRefund(t *testing.T) {
	e := setup(t)
	cust, cour := e.user("customer"), e.courier("on_foot", "approved")
	id := e.order(cust, cour, "picked_up", "online")
	e.exec(`UPDATE orders SET payment_status='paid', paid_amount=100000 WHERE id=$1`, id)
	code, _, raw := e.call(cour, "POST", "/api/orders/"+id+"/dispute", `{"flaggedWeightKg":9}`)
	if code != 201 {
		t.Fatal(raw)
	}
	if code, _, raw = e.call(cust, "POST", "/api/orders/"+id+"/dispute/decision", `{"decision":"reject"}`); code != 200 {
		t.Fatal(raw)
	}
	ticket := e.str(`SELECT id::text FROM support_tickets WHERE user_id=$1 AND kind='refund' AND (payload->>'amount')::int=100000`, cust.id)
	admin := e.user("admin")
	if code, _, raw = e.call(admin, "POST", "/api/admin/tickets/"+ticket+"/resolve", ""); code != 200 {
		t.Fatal(raw)
	}
	if got := e.str(`SELECT payment_status::text FROM orders WHERE id=$1`, id); got != "refunded" {
		t.Fatal(got)
	}
	// A second report must not reopen a decided dispute.
	if code, _, _ = e.call(cour, "POST", "/api/orders/"+id+"/dispute", `{"flaggedWeightKg":9}`); code == 200 || code == 201 {
		t.Fatalf("reopened dispute: %d", code)
	}
}

func TestPayoutOnePendingAndPaidOnce(t *testing.T) {
	e := setup(t)
	cour := e.courier("on_foot", "approved")
	e.exec(`UPDATE courier_profiles SET card_number='6037991234567894', sheba='IR120170000000123456789123' WHERE user_id=$1`, cour.id)
	e.exec(`INSERT INTO wallets (user_id, balance) VALUES ($1, 80000)`, cour.id)
	var ok atomic.Int32
	var wg sync.WaitGroup
	for i := 0; i < 6; i++ {
		wg.Add(1)
		go func() {
			defer wg.Done()
			if code, _, _ := e.call(cour, "POST", "/api/courier/payout", ""); code == 201 {
				ok.Add(1)
			}
		}()
	}
	wg.Wait()
	if ok.Load() != 1 {
		t.Fatalf("%d payout requests", ok.Load())
	}
	ticket := e.str(`SELECT id::text FROM support_tickets WHERE user_id=$1 AND kind='payout'`, cour.id)
	admin := e.user("admin")
	ok.Store(0)
	for i := 0; i < 6; i++ {
		wg.Add(1)
		go func() {
			defer wg.Done()
			if code, _, _ := e.call(admin, "POST", "/api/admin/tickets/"+ticket+"/resolve", ""); code == 200 {
				ok.Add(1)
			}
		}()
	}
	wg.Wait()
	if ok.Load() != 1 || e.balance(cour) != 0 {
		t.Fatalf("resolved %d times, balance %d", ok.Load(), e.balance(cour))
	}
}

func TestTicketAccess(t *testing.T) {
	e := setup(t)
	owner, other, admin := e.user("customer"), e.user("customer"), e.user("admin")
	code, body, raw := e.call(owner, "POST", "/api/tickets", `{"subject":"s","message":"m"}`)
	if code != 201 {
		t.Fatal(raw)
	}
	url := "/api/tickets/" + body["id"].(string) + "/messages"
	for _, m := range []string{"GET", "POST"} {
		if code, _, _ := e.call(other, m, url, `{"message":"hi"}`); code != 404 {
			t.Fatalf("stranger %s: %d", m, code)
		}
	}
	for _, m := range []string{`{"message":"  "}`, `{"message":"` + strings.Repeat("x", 2001) + `"}`} {
		if code, _, _ := e.call(owner, "POST", url, m); code != 400 {
			t.Fatalf("bad message accepted: %d", code)
		}
	}
	if code, _, raw := e.call(admin, "POST", url, `{"message":"ok"}`); code != 200 {
		t.Fatal(raw)
	}
	if _, _, raw := e.call(owner, "GET", url, ""); !strings.Contains(raw, `"message":"ok"`) || !strings.Contains(raw, `"admin"`) {
		t.Fatalf("thread: %s", raw)
	}
	if _, _, raw := e.call(owner, "GET", "/api/tickets", ""); !strings.Contains(raw, `"subject":"s"`) {
		t.Fatalf("list: %s", raw)
	}
	e.exec(`UPDATE support_tickets SET status='closed' WHERE id=$1`, body["id"])
	if code, _, _ := e.call(owner, "POST", url, `{"message":"again"}`); code != 409 {
		t.Fatalf("closed: %d", code)
	}
	if code, _, _ := e.call(owner, "POST", "/api/tickets", `{"subject":"s","message":"m","kind":"payout","payload":{"amount":5}}`); code != 400 {
		t.Fatalf("payout kind: %d", code)
	}
	notifyUser(context.Background(), owner.id, admin.id, notice{Title: "t", Body: "b"})
	if _, _, raw := e.call(owner, "GET", "/api/notifications", ""); !strings.Contains(raw, `"title":"t"`) {
		t.Fatalf("notifications: %s", raw)
	}
}

func TestGuardianConsentNeedsServerVerifiedOTP(t *testing.T) {
	e := setup(t)
	t.Setenv("OTP_DEV_CODE", "111111")
	t.Setenv("OTP_DISABLE_RATE", "1")
	minor := e.courier("on_foot", "pending")
	birth := time.Now().AddDate(-16, 0, 0).Format("2006-01-02")
	guardian := "09125550001"
	submit := func(mobile, bd string) (int, map[string]any, string) {
		return e.call(minor, "POST", "/api/courier/kyc/submit",
			`{"birthDate":"`+bd+`","guardian":{"guardianFullName":"ولی آزمایشی","guardianMobile":"`+mobile+`","otpVerified":true}}`)
	}
	if code, body, raw := submit(guardian, birth); code != 400 || body["code"] != "guardian_otp_required" {
		t.Fatalf("browser flag trusted: %d %s", code, raw)
	}
	if code, body, raw := submit(guardian, ""); code != 400 || body["code"] != "birth_date_required" {
		t.Fatalf("missing birth date: %d %s", code, raw)
	}
	for _, bad := range []string{"2090-01-01", "1800-01-01", "yesterday"} {
		if code, _, _ := submit(guardian, bad); code != 400 {
			t.Fatalf("birth %s accepted", bad)
		}
	}
	otpBody := func(mobile, code string) string {
		return `{"phone":"` + mobile + `","purpose":"guardian_consent","role":"courier","code":"` + code + `"}`
	}
	if code, _, _ := e.call(person{}, "POST", "/api/otp/request", otpBody(guardian, "")); code != 401 {
		t.Fatalf("anonymous consent request: %d", code)
	}
	if code, _, _ := e.call(minor, "POST", "/api/otp/request", otpBody(minor.phone, "")); code != 400 {
		t.Fatalf("own phone: %d", code)
	}
	if code, _, raw := e.call(minor, "POST", "/api/otp/request", otpBody(guardian, "")); code != 200 {
		t.Fatal(raw)
	}
	if code, _, raw := e.call(minor, "POST", "/api/otp/verify", otpBody(guardian, "111111")); code != 200 {
		t.Fatal(raw)
	}
	// Another courier cannot reuse this verification.
	other := e.courier("on_foot", "pending")
	if code, _, _ := e.call(other, "POST", "/api/courier/kyc/submit",
		`{"birthDate":"`+birth+`","guardian":{"guardianFullName":"ولی آزمایشی","guardianMobile":"`+guardian+`"}}`); code != 400 {
		t.Fatalf("reused: %d", code)
	}
	terms := e.str(`INSERT INTO terms_versions (role, version, content, created_by) VALUES ('courier','1','c',$1) RETURNING id::text`, minor.id)
	code, _, raw := e.call(minor, "POST", "/api/courier/kyc/submit",
		`{"termsVersionId":"`+terms+`","birthDate":"`+birth+`","guardian":{"guardianFullName":"ولی آزمایشی","guardianMobile":"`+guardian+`"}}`)
	if code != 200 {
		t.Fatalf("submit: %d %s", code, raw)
	}
	e.exec(`UPDATE courier_profiles SET kyc_status='rejected', kyc_rejections=4 WHERE user_id=$1`, minor.id)
	if code, body, raw := submit(guardian, birth); code != 409 || body["code"] != "kyc_retry_limit" {
		t.Fatalf("retry limit: %d %s", code, raw)
	}
}

func TestOTPStoreCapsAttemptsAndRate(t *testing.T) {
	e := setup(t)
	ctx := context.Background()
	key := otp.Key{Phone: "09125550099", Purpose: "login"}
	if _, err := otp.DefaultStore.Issue(ctx, key, "123456", true); err != nil {
		t.Fatal(err)
	}
	if got := e.str(`SELECT code FROM otp_codes WHERE phone=$1`, key.Phone); got == "123456" || len(got) != 64 {
		t.Fatalf("code not hashed: %s", got)
	}
	var wg sync.WaitGroup
	for i := 0; i < 20; i++ {
		wg.Add(1)
		go func() { defer wg.Done(); _ = otp.DefaultStore.Verify(ctx, key, "000000") }()
	}
	wg.Wait()
	if n := e.num(`SELECT attempts FROM otp_codes WHERE phone=$1`, key.Phone); n != otp.MaxAttempts {
		t.Fatalf("attempts %d", n)
	}
	if err := otp.DefaultStore.Verify(ctx, key, "123456"); err != otp.ErrTooMany {
		t.Fatalf("after cap: %v", err)
	}
	var issued atomic.Int32
	for i := 0; i < 8; i++ {
		wg.Add(1)
		go func() {
			defer wg.Done()
			if _, err := otp.DefaultStore.Issue(ctx, key, "654321", true); err == nil {
				issued.Add(1)
			}
		}()
	}
	wg.Wait()
	if issued.Load() != otp.RateLimit-1 {
		t.Fatalf("issued %d more", issued.Load())
	}
	if err := otp.DefaultStore.Verify(ctx, key, "654321"); err != nil {
		t.Fatal(err)
	}
}

func TestTierMatching(t *testing.T) {
	e := setup(t)
	e.exec(`UPDATE orders SET status='cancelled' WHERE status='placed'`)
	cust := e.user("customer")
	id := e.order(cust, person{}, "placed", "cash")
	e.exec(`UPDATE orders SET recipient_phone='09120001122' WHERE id=$1`, id)
	bike, walker := e.courier("two_wheel", "approved"), e.courier("on_foot", "approved")
	pendingWalker := e.courier("on_foot", "pending")
	list := "/api/orders/available?lat=35.7&lng=51.4"
	if _, _, raw := e.call(bike, "GET", list, ""); strings.Contains(raw, id) {
		t.Fatal("other tier sees the order")
	}
	if _, _, raw := e.call(pendingWalker, "GET", list, ""); strings.Contains(raw, id) {
		t.Fatal("unapproved courier sees the order")
	}
	_, _, raw := e.call(walker, "GET", list, "")
	if !strings.Contains(raw, id) || strings.Contains(raw, "09120001122") {
		t.Fatalf("radar: %s", raw)
	}
	if _, _, raw := e.call(walker, "GET", "/api/orders/"+id, ""); strings.Contains(raw, "09120001122") {
		t.Fatal("recipient phone leaked before accept")
	}
	if code, body, raw := e.call(bike, "POST", "/api/orders/"+id+"/accept", ""); code != 409 || body["code"] != "tier_mismatch" {
		t.Fatalf("%d %s", code, raw)
	}
	other := e.order(cust, person{}, "placed", "cash")
	var won atomic.Int32
	var wg sync.WaitGroup
	for _, o := range []string{id, other} {
		wg.Add(1)
		go func() {
			defer wg.Done()
			if code, _, _ := e.call(walker, "POST", "/api/orders/"+o+"/accept", ""); code == 200 {
				won.Add(1)
			}
		}()
	}
	wg.Wait()
	if won.Load() != 1 {
		t.Fatalf("courier holds %d orders", won.Load())
	}
}

func TestDistanceLimitAndExpiry(t *testing.T) {
	e := setup(t)
	old := routeFn
	defer func() { routeFn = old }()
	routeFn = func(_, _, _, _ float64) (int, int, error) { return 7000, 0, nil }
	e.exec(`UPDATE app_settings SET value='5' WHERE key='max_order_distance_km'`)
	cust := e.user("customer")
	body := `{"tier":"on_foot","originAddress":"a","originLat":35.7,"originLng":51.4,"destAddress":"b","destLat":35.8,"destLng":51.5,"declaredWeightKg":1,"recipientName":"علی","recipientPhone":"09120000001"}`
	code, out, raw := e.call(cust, "POST", "/api/orders", body)
	if code != 400 || out["code"] != "distance_too_far" || out["maxDistanceKm"] != float64(5) {
		t.Fatalf("%d %s", code, raw)
	}
	routeFn = func(_, _, _, _ float64) (int, int, error) { return 2000, 0, nil }
	code, out, raw = e.call(cust, "POST", "/api/orders", body)
	if code != 201 {
		t.Fatal(raw)
	}
	id := out["id"].(string)
	// Expiry was switched on before this order was made.
	e.exec(`INSERT INTO app_settings (key, value) VALUES ('order_expiry_since', (now() - interval '1 day')::text)
		ON CONFLICT (key) DO UPDATE SET value=EXCLUDED.value`)
	e.exec(`UPDATE orders SET created_at = now() - interval '31 minutes' WHERE id=$1`, id)
	expireUnmatched(context.Background())
	if got := e.str(`SELECT status::text FROM orders WHERE id=$1`, id); got != "cancelled" {
		t.Fatal(got)
	}
	if n := e.num(`SELECT count(*) FROM user_notifications WHERE user_id=$1`, cust.id); n != 1 {
		t.Fatalf("%d notifications", n)
	}
}

func TestLocationStreamAccess(t *testing.T) {
	e := setup(t)
	old := sseInterval
	sseInterval = 20 * time.Millisecond
	defer func() { sseInterval = old }()
	cust, cour := e.user("customer"), e.courier("on_foot", "approved")
	id := e.order(cust, cour, "in_transit", "cash")
	url := "/api/sse/orders/" + id + "/location"
	if code, _, _ := e.call(person{}, "GET", url, ""); code != 401 {
		t.Fatalf("anonymous %d", code)
	}
	if code, _, _ := e.call(e.user("customer"), "GET", url, ""); code != 403 {
		t.Fatalf("stranger %d", code)
	}
	go func() {
		time.Sleep(100 * time.Millisecond)
		_, _ = e.pool.Exec(context.Background(), `UPDATE orders SET status='delivered' WHERE id=$1`, id)
	}()
	code, _, raw := e.call(cust, "GET", url, "")
	if code != 200 || !strings.Contains(raw, `"event":"end"`) {
		t.Fatalf("%d %s", code, raw)
	}
	if code, _, _ := e.call(cust, "GET", url, ""); code != 204 {
		t.Fatalf("finished %d", code)
	}
}

func TestDeactivatedUserAndDemotedAdminLoseAccess(t *testing.T) {
	e := setup(t)
	admin := e.user("admin")
	e.exec(`UPDATE users SET role='customer' WHERE id=$1`, admin.id)
	if code, _, _ := e.call(admin, "POST", "/api/push/send", `{}`); code != 403 {
		t.Fatalf("demoted admin %d", code)
	}
	u := e.user("customer")
	e.exec(`UPDATE users SET is_active=false WHERE id=$1`, u.id)
	if code, _, _ := e.call(u, "GET", "/api/notifications", ""); code != 401 {
		t.Fatalf("deactivated %d", code)
	}
}

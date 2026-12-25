package handlers

// Defects found in the independent review of the hardening change.

import (
	"context"
	"net/http"
	"net/http/httptest"
	"os"
	"strings"
	"sync"
	"sync/atomic"
	"testing"
	"time"

	"github.com/barrow/api/internal/db"
	"github.com/barrow/api/internal/services/storage"
	"github.com/go-chi/chi/v5"
)

func (e *env) age(order string, d time.Duration) {
	e.exec(`UPDATE orders SET created_at = now() - make_interval(secs => $2) WHERE id=$1`, order, d.Seconds())
}

func (e *env) status(order string) string {
	return e.str(`SELECT status::text FROM orders WHERE id=$1`, order)
}

// The first run after deploy must not cancel the orders that were already open.
func TestExpiryFirstRunLeavesExistingOrders(t *testing.T) {
	e := setup(t)
	cust := e.user("customer")
	e.exec(`DELETE FROM app_settings WHERE key='order_expiry_since'`)
	old := e.order(cust, person{}, "placed", "cash")
	e.age(old, 72*time.Hour)
	expireUnmatched(context.Background())
	background.Wait()
	if got := e.status(old); got != "placed" {
		t.Fatalf("an order from before the feature was %s", got)
	}

	// Once enabled, orders created afterwards expire, except paid ones.
	e.exec(`UPDATE app_settings SET value=(now() - interval '2 hours')::text WHERE key='order_expiry_since'`)
	fresh := e.order(cust, person{}, "placed", "cash")
	paid := e.order(cust, person{}, "placed", "online")
	verified := e.order(cust, person{}, "placed", "online")
	open := e.order(cust, person{}, "placed", "online")
	e.pendingPayment(open, "A-exp-"+open[:8], 100000)
	e.exec(`UPDATE orders SET payment_status='paid', paid_amount=100000 WHERE id=$1`, paid)
	e.exec(`INSERT INTO payments (order_id, authority, amount, status) VALUES ($1,$2,100000,'verified')`, verified, "A-ver-"+verified[:8])
	for _, id := range []string{fresh, paid, verified, open} {
		e.age(id, time.Hour)
	}
	expireUnmatched(context.Background())
	background.Wait()
	for id, want := range map[string]string{fresh: "cancelled", paid: "placed", verified: "placed", open: "cancelled", old: "placed"} {
		if got := e.status(id); got != want {
			t.Fatalf("order %s is %s, want %s", id, got, want)
		}
	}
	if got := e.str(`SELECT status FROM payments WHERE order_id=$1`, open); got != "cancelled" {
		t.Fatalf("pending payment of an expired order is %s", got)
	}

	// Switching the feature off and on again starts over.
	e.exec(`UPDATE app_settings SET value='0' WHERE key='max_courier_wait_min'`)
	defer e.exec(`UPDATE app_settings SET value='30' WHERE key='max_courier_wait_min'`)
	expireUnmatched(context.Background())
	if n := e.num(`SELECT count(*) FROM app_settings WHERE key='order_expiry_since'`); n != 0 {
		t.Fatal("switching expiry off must forget when it was enabled")
	}
}

func TestZeroCommissionRuleChargesNothing(t *testing.T) {
	if got := splitFare(100000, &commissionInput{Type: "percentage", Value: 0}, 15); got.Commission != 0 || got.Payout != 100000 {
		t.Fatalf("%+v", got)
	}
}

func TestResolvedTicketCannotBeResolvedAgain(t *testing.T) {
	e := setup(t)
	cust, cour, admin := e.user("customer"), e.courier("on_foot", "approved"), e.user("admin")
	id := e.order(cust, cour, "picked_up", "online")
	e.exec(`UPDATE orders SET payment_status='paid', paid_amount=100000 WHERE id=$1`, id)
	if code, _, raw := e.call(cust, "POST", "/api/orders/"+id+"/status", `{"status":"cancelled"}`); code != 200 {
		t.Fatal(raw)
	}
	e.exec(`INSERT INTO wallets (user_id, balance) VALUES ($1, 80000)`, cour.id)
	e.exec(`UPDATE courier_profiles SET card_number='6037991234567894', sheba='IR120170000000123456789123' WHERE user_id=$1`, cour.id)
	if code, _, raw := e.call(cour, "POST", "/api/courier/payout", ""); code != 201 {
		t.Fatal(raw)
	}
	for _, ticket := range []string{
		e.str(`SELECT id::text FROM support_tickets WHERE user_id=$1 AND kind='refund'`, cust.id),
		e.str(`SELECT id::text FROM support_tickets WHERE user_id=$1 AND kind='payout'`, cour.id),
	} {
		url := "/api/admin/tickets/" + ticket + "/resolve"
		if code, _, raw := e.call(admin, "POST", url, ""); code != 200 {
			t.Fatal(raw)
		}
		e.exec(`UPDATE support_tickets SET status='open' WHERE id=$1`, ticket)
		if code, _, raw := e.call(admin, "POST", url, ""); code != 409 {
			t.Fatalf("second resolve told the admin to pay again: %d %s", code, raw)
		}
	}
}

// A code replaced by a newer one must not come back to life.
func TestSupersededOTPStaysDead(t *testing.T) {
	e := setup(t)
	_ = e
	ctx := context.Background()
	for name, store := range map[string]otpStore{"postgres": db.OTPStore{Pool: testPool}, "memory": newMemoryOTP()} {
		k := otpKey("09350000001", "login")
		if name == "postgres" {
			k = otpKey("09350000002", "login")
		}
		if _, err := store.Issue(ctx, k, "111111", false); err != nil {
			t.Fatal(err)
		}
		time.Sleep(5 * time.Millisecond)
		if _, err := store.Issue(ctx, k, "222222", false); err != nil {
			t.Fatal(err)
		}
		if err := store.Verify(ctx, k, "222222"); err != nil {
			t.Fatal(err)
		}
		if err := store.Verify(ctx, k, "111111"); err == nil {
			t.Fatalf("%s: the older code still works", name)
		}
	}
}

func TestPlacedOrderHiddenFromUnsuitableCouriers(t *testing.T) {
	e := setup(t)
	cust := e.user("customer")
	id := e.order(cust, person{}, "placed", "cash")
	for name, p := range map[string]person{
		"no profile": e.user("courier"),
		"pending":    e.courier("on_foot", "pending"),
		"wrong tier": e.courier("four_wheel", "approved"),
	} {
		if code, _, raw := e.call(p, "GET", "/api/orders/"+id, ""); code != 403 {
			t.Fatalf("%s courier read the order: %d %s", name, code, raw)
		}
	}
	if code, _, raw := e.call(e.courier("on_foot", "approved"), "GET", "/api/orders/"+id, ""); code != 200 {
		t.Fatal(raw)
	}
}

func TestMinorNeedsConsentToBeApproved(t *testing.T) {
	e := setup(t)
	admin := e.user("admin")
	decide := func(p person) int {
		code, _, _ := e.call(admin, "POST", "/api/admin/kyc/"+p.id+"/decision", `{"decision":"approved"}`)
		return code
	}
	born := func(years int) person {
		p := e.courier("on_foot", "pending")
		e.exec(`UPDATE users SET birth_date=(now() - make_interval(years => $2))::date WHERE id=$1`, p.id, years)
		return p
	}
	child, teen := born(14), born(16)
	for _, p := range []person{child, teen} {
		if code := decide(p); code != 409 {
			t.Fatalf("approved without consent: %d", code)
		}
	}
	e.exec(`INSERT INTO guardian_consents (user_id, guardian_full_name, guardian_mobile, otp_verified) VALUES ($1,'x y z','09120000000',true)`, teen.id)
	if code := decide(teen); code != 200 {
		t.Fatalf("teen with consent: %d", code)
	}
	if code := decide(born(30)); code != 200 {
		t.Fatalf("adult: %d", code)
	}
}

func TestGuardianLetterMustBeOwnUpload(t *testing.T) {
	e := setup(t)
	cour := e.courier("on_foot", "pending")
	guardian := "09361112233"
	ctx := context.Background()
	k := otpKey(guardian, "guardian_consent")
	k.UserID = cour.id
	store := db.OTPStore{Pool: e.pool}
	if _, err := store.Issue(ctx, k, "123456", false); err != nil {
		t.Fatal(err)
	}
	if err := store.Verify(ctx, k, "123456"); err != nil {
		t.Fatal(err)
	}
	body := func(url string) string {
		return `{"birthDate":"` + time.Now().AddDate(-16, 0, 0).Format("2006-01-02") + `","guardian":{"guardianFullName":"نام سرپرست","guardianMobile":"` + guardian + `","letterUrl":"` + url + `"}}`
	}
	for _, url := range []string{"javascript:alert(1)", "https://evil.example/x.pdf", "/api/courier/media/someone-else/guardian_letter_1.pdf", "/api/courier/media/" + cour.id + "/../x"} {
		if code, _, raw := e.call(cour, "POST", "/api/courier/kyc/submit", body(url)); code != 400 {
			t.Fatalf("%q accepted: %d %s", url, code, raw)
		}
	}
	if code, _, raw := e.call(cour, "POST", "/api/courier/kyc/submit", body("/api/courier/media/"+cour.id+"/guardian_letter_1.pdf")); code != 200 {
		t.Fatal(raw)
	}
}

func TestRepeatedDeliveryReportsCashTaken(t *testing.T) {
	e := setup(t)
	cust, cour := e.user("customer"), e.courier("on_foot", "approved")
	id := e.order(cust, cour, "in_transit", "cash")
	for i := 0; i < 2; i++ {
		_, body, raw := e.call(cour, "POST", "/api/orders/"+id+"/status", deliverBody)
		if body["cashCollected"] != float64(100000) {
			t.Fatalf("call %d: %s", i, raw)
		}
	}
}

func TestLockScreenHasNoMessageTextOrReason(t *testing.T) {
	long := strings.Repeat("آ", 2000)
	if got := len([]rune(lockScreen(notice{Title: "t", Body: long}).Body)); got > maxPushBody+1 {
		t.Fatalf("push body is %d characters; long bodies cannot be encrypted", got)
	}
}

func TestBackgroundTasksAreBounded(t *testing.T) {
	setup(t)
	release := make(chan struct{})
	var started atomic.Int32
	for i := 0; i < 1000; i++ {
		goBackground(time.Minute, func(context.Context) { started.Add(1); <-release })
	}
	time.Sleep(200 * time.Millisecond)
	n := started.Load()
	close(release)
	background.Wait()
	if n > 200 {
		t.Fatalf("%d goroutines at once", n)
	}
}

func TestWalletTopupDisabledButStartedOnesCredit(t *testing.T) {
	e := setup(t)
	var requests atomic.Int32
	srv := httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		if strings.HasSuffix(r.URL.Path, "/request.json") {
			requests.Add(1)
		}
		w.Write([]byte(`{"data":{"code":100,"authority":"A-new","ref_id":5}}`))
	}))
	defer srv.Close()
	t.Setenv("ZARINPAL_API_BASE", srv.URL)
	t.Setenv("ZARINPAL_MERCHANT_ID", "test")
	t.Setenv("ZARINPAL_LIVE", "false")
	cust := e.user("customer")
	code, body, raw := e.call(cust, "POST", "/api/payments/zarinpal/request", `{"amount":50000}`)
	if code != 503 || body["code"] != "wallet_disabled" || requests.Load() != 0 {
		t.Fatalf("%d %s (gateway asked %d times)", code, raw, requests.Load())
	}
	authority := "A-old-" + cust.id[:8]
	if err := db.InsertTopupPayment(context.Background(), e.pool, cust.id, authority, 50000); err != nil {
		t.Fatal(err)
	}
	e.exec(`UPDATE payments SET status='cancelled' WHERE authority=$1`, authority)
	for i := 0; i < 2; i++ {
		if _, body, raw := e.call(person{}, "GET", "/api/payments/zarinpal/verify?Status=OK&Authority="+authority, ""); body["status"] != "success" {
			t.Fatal(raw)
		}
	}
	if got := e.balance(cust); got != 50000 {
		t.Fatalf("balance %d", got)
	}
}

// Personal documents must never reach a bucket with public URLs.
func TestUploadsStayOnDisk(t *testing.T) {
	var remote atomic.Int32
	srv := httptest.NewServer(http.HandlerFunc(func(http.ResponseWriter, *http.Request) { remote.Add(1) }))
	defer srv.Close()
	dir := t.TempDir()
	t.Setenv("UPLOAD_DIR", dir)
	t.Setenv("SUPABASE_URL", srv.URL)
	t.Setenv("SUPABASE_SERVICE_ROLE_KEY", "k")
	url, err := storage.Upload("kyc-documents", "u/national_id_1.jpg", []byte("x"))
	if err != nil {
		t.Fatal(err)
	}
	if remote.Load() != 0 || strings.HasPrefix(url, "http") {
		t.Fatalf("document left the server: %s", url)
	}
	if _, err := os.Stat(url); err != nil {
		t.Fatal(err)
	}
}

func TestPushShowsNoChatTextOrCancelReason(t *testing.T) {
	e := setup(t)
	var mu sync.Mutex
	var shown []string
	old := pushTo
	pushTo = func(n notice, _ ...string) { mu.Lock(); shown = append(shown, n.Title+" "+n.Body); mu.Unlock() }
	defer func() { pushTo = old }()
	cust, cour, admin := e.user("customer"), e.courier("on_foot", "approved"), e.user("admin")
	id := e.order(cust, cour, "matched", "cash")
	r := chi.NewRouter()
	r.Post("/api/orders/{id}/messages", PostOrderMessage)
	r.Post("/api/admin/orders/{id}/cancel", AdminCancelOrder)
	e.router = r
	if code, _, raw := e.call(cust, "POST", "/api/orders/"+id+"/messages", `{"message":"SECRET-DOOR-CODE"}`); code != 201 {
		t.Fatal(raw)
	}
	if code, _, raw := e.call(admin, "POST", "/api/admin/orders/"+id+"/cancel", `{"reason":"SECRET-REASON"}`); code != 200 {
		t.Fatal(raw)
	}
	if all := strings.Join(shown, "|"); strings.Contains(all, "SECRET") || len(shown) < 3 {
		t.Fatalf("lock screen: %s", all)
	}
	if n := e.num(`SELECT count(*) FROM notifications WHERE message LIKE '%SECRET-REASON%'`); n == 0 {
		t.Fatal("the reason must still be shown inside the app")
	}
}

func TestAgeFollowsTheDateInIran(t *testing.T) {
	bd := time.Date(2008, 3, 21, 0, 0, 0, 0, time.UTC)
	for at, want := range map[time.Time]int{
		time.Date(2026, 3, 20, 20, 29, 0, 0, time.UTC): 17, // 23:59 in Tehran, the day before
		time.Date(2026, 3, 20, 20, 30, 0, 0, time.UTC): 18, // midnight in Tehran
		time.Date(2023, 3, 20, 20, 30, 0, 0, time.UTC): 15,
	} {
		if got := ageOn(bd, at); got != want {
			t.Fatalf("%v: %d want %d", at, got, want)
		}
	}
}

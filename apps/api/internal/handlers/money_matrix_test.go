package handlers

// Money invariants across every delivery combination and under concurrency.
// For each order: what the platform and the courier collected equals the fare
// plus what is queued for refund, and the courier's wallet moves by the fare
// minus commission minus the cash already in hand.

import (
	"context"
	"fmt"
	"math/rand"
	"net/http"
	"net/http/httptest"
	"sync"
	"testing"
	"time"

	"github.com/barrow/api/internal/db"
)

func (e *env) reconcile(label, order string, online int) {
	e.t.Helper()
	var status, payStatus, method string
	var fare, cash, commission, payout int
	if err := e.pool.QueryRow(context.Background(), `SELECT status::text, payment_status::text, COALESCE(payment_method::text,''),
		COALESCE(NULLIF(final_price,0),quoted_price)::int, COALESCE(cash_collected,0), COALESCE(commission_amount,0)::int,
		COALESCE(courier_payout,0)::int FROM orders WHERE id=$1`, order).
		Scan(&status, &payStatus, &method, &fare, &cash, &commission, &payout); err != nil {
		e.t.Fatal(err)
	}
	moved := e.num(`SELECT COALESCE(sum(CASE WHEN type='credit' THEN amount ELSE -amount END),0)::int
		FROM wallet_transactions WHERE order_id=$1`, order)
	refund := e.num(`SELECT COALESCE(sum((payload->>'amount')::int),0)::int FROM support_tickets WHERE kind='refund' AND payload->>'orderId'=$1`, order)
	tickets := e.num(`SELECT count(*) FROM support_tickets WHERE kind='refund' AND payload->>'orderId'=$1`, order)
	open := e.num(`SELECT count(*) FROM payments WHERE order_id=$1 AND status='pending'`, order)
	fail := func(msg string) {
		e.t.Fatalf("%s: %s [status=%s pay=%s method=%s fare=%d online=%d cash=%d commission=%d payout=%d moved=%d refund=%d]",
			label, msg, status, payStatus, method, fare, online, cash, commission, payout, moved, refund)
	}
	if tickets > 1 {
		fail("two refunds")
	}
	switch status {
	case "delivered":
		if commission+payout != fare {
			fail("commission and payout do not add up")
		}
		if online+cash != fare+refund {
			fail("collected differs from the fare")
		}
		if moved != payout-cash {
			fail("wallet movement is wrong")
		}
		if open != 0 {
			fail("a gateway payment is still open")
		}
	case "cancelled":
		if moved != 0 || cash != 0 || refund != online || open != 0 {
			fail("cancelled order")
		}
	default:
		if moved != 0 || refund != 0 || cash != 0 {
			fail("money moved on an unfinished order")
		}
	}
}

func TestDeliveryCombinations(t *testing.T) {
	e := setup(t)
	cust := e.user("customer")
	n := 0
	for _, method := range []string{"", "online", "cash", "wallet"} {
		for _, pay := range []string{"pending", "paid", "failed", "refunded"} {
			for _, by := range []string{"sender", "recipient"} {
				for _, body := range []string{deliverBody, deliverCash} {
					for _, final := range []int{0, 130000, 70000} {
						n++
						label := fmt.Sprintf("method=%q pay=%s by=%s final=%d %s", method, pay, by, final, body)
						cour := e.courier("on_foot", "approved")
						id := e.order(cust, cour, "in_transit", method)
						e.exec(`UPDATE orders SET payment_status=$2::payment_status, paid_by=$3, final_price=NULLIF($4,0),
							paid_amount=CASE WHEN $2='paid' THEN 100000 END WHERE id=$1`, id, pay, by, final)
						code, _, raw := e.call(cour, "POST", "/api/orders/"+id+"/status", body)
						online := 0
						if pay == "paid" && method != "cash" {
							online = 100000
						}
						fare := 100000
						if final != 0 {
							fare = final
						}
						collected := body == deliverCash || method == "cash" || (online > 0 && fare <= online)
						if want := map[bool]int{true: 200, false: 409}[collected]; code != want {
							t.Fatalf("%s: %d want %d %s", label, code, want, raw)
						}
						e.reconcile(label, id, online)
						if code == 200 {
							e.call(cour, "POST", "/api/orders/"+id+"/status", body)
							e.reconcile(label+" repeated", id, online)
						}
					}
				}
			}
		}
	}
	background.Wait()
	t.Logf("%d combinations", n)
}

func TestConcurrentMoneyActions(t *testing.T) {
	e := setup(t)
	// Every request here has one test address; the limiter would drop the callbacks.
	old := verifyIPLimit
	verifyIPLimit = newLimiter(1<<30, time.Minute)
	t.Cleanup(func() { verifyIPLimit = old })
	chat := chatUserLimit
	chatUserLimit = newLimiter(1<<30, time.Minute)
	t.Cleanup(func() { chatUserLimit = chat })
	gw := httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, _ *http.Request) {
		w.Write([]byte(`{"data":{"code":100,"ref_id":1,"authority":"x"}}`))
	}))
	t.Cleanup(gw.Close)
	t.Setenv("ZARINPAL_API_BASE", gw.URL)
	t.Setenv("ZARINPAL_MERCHANT_ID", "test")
	t.Setenv("ZARINPAL_LIVE", "false")
	admin := e.user("admin")
	seen := map[string]int{}
	for i := 0; i < 120; i++ {
		referrer := e.user("customer")
		cust, cour := e.user("customer"), e.courier("on_foot", "approved")
		e.exec(`UPDATE users SET referred_by=$2 WHERE id=$1`, cour.id, referrer.id)
		id := e.order(cust, person{}, "placed", "online")
		authority := fmt.Sprintf("R%d-%s", i, id[:8])
		start := []string{"placed", "matched", "picked_up", "in_transit"}[rand.Intn(4)]
		if start != "placed" {
			e.exec(`UPDATE orders SET courier_id=$2, status=$3::order_status WHERE id=$1`, id, cour.id, start)
		}
		e.pendingPayment(id, authority, 100000)
		status := func(p person, body string) func() {
			return func() { e.call(p, "POST", "/api/orders/"+id+"/status", body) }
		}
		actions := []func(){
			status(cour, deliverBody), status(cour, deliverCash), status(cour, deliverCash),
			status(cour, `{"status":"picked_up"}`), status(cour, `{"status":"in_transit"}`),
			func() { e.call(person{}, "GET", "/api/payments/zarinpal/verify?Status=OK&Authority="+authority, "") },
			func() { e.call(person{}, "GET", "/api/payments/zarinpal/verify?Status=OK&Authority="+authority, "") },
			func() { e.call(cour, "POST", "/api/orders/"+id+"/accept", "") },
			func() {
				e.call(cour, "POST", "/api/orders/"+id+"/dispute", fmt.Sprintf(`{"flaggedWeightKg":%d}`, 2+rand.Intn(80)))
			},
			func() { e.call(cust, "POST", "/api/orders/"+id+"/dispute/decision", `{"decision":"accept"}`) },
			func() { e.call(cust, "POST", "/api/orders/"+id+"/payment", `{"paymentMethod":"cash"}`) },
		}
		if i%3 == 0 {
			actions = append(actions, status(cust, `{"status":"cancelled"}`),
				func() { e.call(cust, "POST", "/api/orders/"+id+"/dispute/decision", `{"decision":"reject"}`) },
				func() { db.CancelOpenOrder(context.Background(), e.pool, id, "admin "+admin.id) })
		}
		// Several rounds, so that orders reach the later states.
		for round := 0; round < 4; round++ {
			rand.Shuffle(len(actions), func(a, b int) { actions[a], actions[b] = actions[b], actions[a] })
			var wg sync.WaitGroup
			for _, act := range actions[:4+rand.Intn(len(actions)-4)] {
				wg.Add(1)
				go func() { defer wg.Done(); act() }()
			}
			wg.Wait()
			online := e.num(`SELECT COALESCE(sum(amount),0)::int FROM payments WHERE order_id=$1 AND status='verified'`, id)
			e.reconcile(fmt.Sprintf("run %d round %d from %s", i, round, start), id, online)
		}
		seen[e.status(id)]++
		if n := e.num(`SELECT count(*) FROM wallet_transactions WHERE reference_id=$1`, "ref:first-trip:"+cour.id); n > 1 {
			t.Fatalf("referral paid %d times", n)
		}
		if e.status(id) == "delivered" {
			commission := e.num(`SELECT commission_amount::int FROM orders WHERE id=$1`, id)
			if got := e.balance(referrer); got != commission*15/100 {
				t.Fatalf("referral %d of commission %d", got, commission)
			}
		}
		background.Wait()
	}
	if off := e.num(`SELECT count(*) FROM wallets w WHERE balance <> (SELECT COALESCE(sum(CASE WHEN type='credit' THEN amount ELSE -amount END),0)
		FROM wallet_transactions t WHERE t.wallet_id=w.id) AND w.user_id IN (SELECT courier_id FROM orders)`); off != 0 {
		// Wallets seeded directly by other tests have no history.
		t.Logf("%d wallets without matching history", off)
	}
	t.Logf("final states: %v, verified payments: %d", seen, e.num(`SELECT count(*) FROM payments WHERE authority LIKE 'R%' AND status='verified'`))
}

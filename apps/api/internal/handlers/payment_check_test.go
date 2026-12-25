package handlers

// A verification whose result was lost may have taken the customer's money.

import (
	"context"
	"io"
	"net/http"
	"net/http/httptest"
	"strings"
	"sync/atomic"
	"testing"
	"time"
)

type fakeGateway struct {
	mode  atomic.Value // "lost", "paid", "unpaid"
	calls atomic.Int32
}

func (e *env) flakyGateway() *fakeGateway {
	g := &fakeGateway{}
	g.mode.Store("lost")
	srv := httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		if strings.HasSuffix(r.URL.Path, "/request.json") {
			_, _ = io.WriteString(w, `{"data":{"code":100,"authority":"N`+time.Now().Format("150405.000000000")+`"}}`)
			return
		}
		g.calls.Add(1)
		switch g.mode.Load() {
		case "paid":
			_, _ = io.WriteString(w, `{"data":{"code":101,"ref_id":555},"errors":[]}`)
		case "unpaid":
			w.WriteHeader(400)
			_, _ = io.WriteString(w, `{"data":[],"errors":{"code":-51,"message":"failed"}}`)
		default:
			w.WriteHeader(502)
			_, _ = io.WriteString(w, `<html>bad gateway</html>`)
		}
	}))
	e.t.Cleanup(srv.Close)
	e.t.Setenv("ZARINPAL_API_BASE", srv.URL)
	e.t.Setenv("ZARINPAL_MERCHANT_ID", "test")
	e.t.Setenv("ZARINPAL_LIVE", "false")
	old := verifyIPLimit
	verifyIPLimit = newLimiter(1<<30, time.Minute)
	e.t.Cleanup(func() { verifyIPLimit = old })
	return g
}

// lostPayment is an order whose gateway callback got no usable answer.
func (e *env) lostPayment(cust, cour person, status string) (order, authority string) {
	order = e.order(cust, cour, status, "online")
	authority = "L-" + order[:13]
	e.pendingPayment(order, authority, 100000)
	_, body, raw := e.call(person{}, "GET", "/api/payments/zarinpal/verify?Status=OK&Authority="+authority, "")
	if body["code"] != "payment_check_pending" {
		e.t.Fatalf("lost reply: %s", raw)
	}
	return order, authority
}

func (e *env) refunds(order string) int {
	return e.num(`SELECT COALESCE(sum((payload->>'amount')::int),0)::int FROM support_tickets WHERE kind='refund' AND payload->>'orderId'=$1`, order)
}

func (e *env) flags(order string) int {
	return e.num(`SELECT count(*) FROM support_tickets WHERE kind='payment_check' AND payload->>'orderId'=$1`, order)
}

func TestCashWaitsWhilePaymentIsUnknown(t *testing.T) {
	e := setup(t)
	g := e.flakyGateway()
	cust, cour := e.user("customer"), e.courier("on_foot", "approved")
	id, _ := e.lostPayment(cust, cour, "in_transit")
	for _, body := range []string{deliverCash, deliverBody} {
		code, out, raw := e.call(cour, "POST", "/api/orders/"+id+"/status", body)
		if code != 409 || out["code"] != "payment_check_pending" {
			t.Fatalf("%d %s", code, raw)
		}
	}
	if e.status(id) != "in_transit" || e.balance(cour) != 0 {
		t.Fatal("something was settled")
	}
	if code, out, raw := e.call(cust, "POST", "/api/orders/"+id+"/payment", `{"paymentMethod":"cash"}`); code != 409 || out["code"] != "payment_check_pending" {
		t.Fatalf("choose cash: %d %s", code, raw)
	}
	if code, out, raw := e.call(cust, "POST", "/api/payments/zarinpal/request", `{"orderId":"`+id+`"}`); code != 409 || out["code"] != "payment_check_pending" {
		t.Fatalf("second online payment: %d %s", code, raw)
	}

	// The gateway comes back and says the money was taken.
	g.mode.Store("paid")
	code, out, raw := e.call(cour, "POST", "/api/orders/"+id+"/status", deliverCash)
	if code != 409 || out["code"] != "paid_online" || e.status(id) != "in_transit" {
		t.Fatalf("%d %s", code, raw)
	}
	code, out, raw = e.call(cour, "POST", "/api/orders/"+id+"/status", deliverBody)
	if code != 200 || out["cashCollected"] != float64(0) {
		t.Fatalf("%d %s", code, raw)
	}
	e.reconcile("lost then paid", id, 100000)
	background.Wait()
}

func TestCashAllowedOnceGatewaySaysUnpaid(t *testing.T) {
	e := setup(t)
	g := e.flakyGateway()
	cust, cour := e.user("customer"), e.courier("on_foot", "approved")
	id, _ := e.lostPayment(cust, cour, "in_transit")
	g.mode.Store("unpaid")
	if code, _, raw := e.call(cour, "POST", "/api/orders/"+id+"/status", deliverCash); code != 200 {
		t.Fatalf("%d %s", code, raw)
	}
	e.reconcile("lost then unpaid", id, 0)
	if e.flags(id) != 0 {
		t.Fatal("nothing to review")
	}
	background.Wait()
}

func TestCourierIsNotStuckForever(t *testing.T) {
	e := setup(t)
	g := e.flakyGateway()
	cust, cour := e.user("customer"), e.courier("on_foot", "approved")
	id, authority := e.lostPayment(cust, cour, "in_transit")
	e.exec(`UPDATE payments SET unknown_since = now() - interval '16 minutes' WHERE authority=$1`, authority)
	if code, _, raw := e.call(cour, "POST", "/api/orders/"+id+"/status", deliverCash); code != 200 {
		t.Fatalf("%d %s", code, raw)
	}
	if e.flags(id) != 1 {
		t.Fatalf("%d admin flags", e.flags(id))
	}
	// Later the gateway answers: the customer had paid as well.
	g.mode.Store("paid")
	e.exec(`UPDATE payments SET next_check_at = now() WHERE authority=$1`, authority)
	reconcilePayments(context.Background())
	reconcilePayments(context.Background())
	if e.refunds(id) != 100000 {
		t.Fatalf("refund %d", e.refunds(id))
	}
	e.reconcile("cash then found paid", id, 100000)
	background.Wait()
}

func TestBackgroundReconcileSettlesAndGivesUp(t *testing.T) {
	e := setup(t)
	g := e.flakyGateway()
	cust, cour := e.user("customer"), e.courier("on_foot", "approved")
	paid, a1 := e.lostPayment(cust, cour, "picked_up")
	cancelled, a2 := e.lostPayment(cust, cour, "matched")
	if code, _, raw := e.call(cust, "POST", "/api/orders/"+cancelled+"/status", `{"status":"cancelled"}`); code != 200 {
		t.Fatal(raw)
	}
	g.mode.Store("paid")
	e.exec(`UPDATE payments SET next_check_at = now() WHERE authority IN ($1,$2)`, a1, a2)
	reconcilePayments(context.Background())
	if got := e.str(`SELECT payment_status::text||' '||paid_amount FROM orders WHERE id=$1`, paid); got != "paid 100000" {
		t.Fatal(got)
	}
	if e.refunds(cancelled) != 100000 {
		t.Fatalf("cancelled order refund %d", e.refunds(cancelled))
	}
	e.reconcile("cancelled then found paid", cancelled, 100000)

	g.mode.Store("lost")
	lost, a3 := e.lostPayment(cust, cour, "picked_up")
	before := g.calls.Load()
	for i := 0; i < 30; i++ {
		e.exec(`UPDATE payments SET next_check_at = now() WHERE authority=$1 AND next_check_at IS NOT NULL`, a3)
		reconcilePayments(context.Background())
	}
	if n := g.calls.Load() - before; n < 5 || n > 15 {
		t.Fatalf("%d background attempts", n)
	}
	if e.flags(lost) != 1 {
		t.Fatalf("%d admin flags", e.flags(lost))
	}
	background.Wait()
}

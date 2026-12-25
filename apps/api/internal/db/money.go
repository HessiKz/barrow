package db

// Every change that moves money, or decides whether money is still owed, lives
// here. Each one locks the order row first, so delivery, cancellation, cash
// selection and gateway verification cannot interleave.

import (
	"context"
	"encoding/json"
	"errors"
	"strconv"
	"strings"
	"time"

	"github.com/barrow/api/internal/types"
	"github.com/jackc/pgx/v5"
	"github.com/jackc/pgx/v5/pgxpool"
)

var (
	ErrBadTransition = errors.New("invalid transition")
	ErrPayoutOpen    = errors.New("payout request already open")
)

// PaymentRequiredError means delivery was refused because money is still owed.
type PaymentRequiredError struct{ AmountDue int }

func (e *PaymentRequiredError) Error() string {
	return "payment required: " + strconv.Itoa(e.AmountDue)
}

// Fare is the price of the order after any accepted weight correction.
func Fare(o *types.Order) int {
	if o.FinalPrice != nil && *o.FinalPrice > 0 {
		return *o.FinalPrice
	}
	return o.QuotedPrice
}

// Differences smaller than one gateway step are rounding, not debt.
const moneyStep = 1000

// AmountDue is what the customer or recipient still owes.
func AmountDue(o *types.Order) int {
	if o.Status == "cancelled" || o.Status == "delivered" || o.Status == "closed" || o.Status == "paid" {
		return 0
	}
	if o.PaymentStatus != "paid" {
		return Fare(o)
	}
	if o.PaidAmount != nil {
		if d := Fare(o) - *o.PaidAmount; d >= moneyStep {
			return d
		}
	}
	return 0
}

func lockOrder(ctx context.Context, tx pgx.Tx, id string) (*types.Order, error) {
	return scanOrder(tx.QueryRow(ctx, `SELECT `+orderColumns+` FROM orders WHERE `+orderKey(id)+`=$1 FOR UPDATE`, id))
}

func cancelPendingPaymentsTx(ctx context.Context, tx pgx.Tx, orderID string) error {
	_, err := tx.Exec(ctx, `UPDATE payments SET status='cancelled' WHERE order_id=$1 AND status='pending'`, orderID)
	return err
}

// paidSoFar is what was really collected for a paid order.
func paidSoFar(ctx context.Context, tx pgx.Tx, o *types.Order) (int, error) {
	if o.PaidAmount != nil {
		return *o.PaidAmount, nil
	}
	var amount int
	err := tx.QueryRow(ctx, `SELECT amount FROM payments WHERE order_id=$1 AND status='verified' LIMIT 1`, o.ID).Scan(&amount)
	if errors.Is(err, pgx.ErrNoRows) {
		return Fare(o), nil
	}
	return amount, err
}

// openRefundTicket queues money the platform owes back to the sender, for an
// admin to return by hand (wallet spending is disabled). There is one per order,
// plus one per extra gateway capture, named by its authority.
func openRefundTicket(ctx context.Context, tx pgx.Tx, o *types.Order, amount int, authority string) error {
	if amount < moneyStep {
		return nil
	}
	var exists bool
	if err := tx.QueryRow(ctx, `SELECT EXISTS(SELECT 1 FROM support_tickets
		WHERE user_id=$1 AND kind='refund' AND payload->>'orderId'=$2
		  AND COALESCE(payload->>'authority','')=$3)`, o.CustomerID, o.ID, authority).Scan(&exists); err != nil {
		return err
	}
	if exists {
		return nil
	}
	data := map[string]any{"orderId": o.ID, "orderNumber": o.OrderNumber, "amount": amount}
	if authority != "" {
		data["authority"] = authority
	}
	payload, _ := json.Marshal(data)
	msg := "بازگشت وجه سفارش " + o.OrderNumber + " به مبلغ " + strconv.Itoa(amount) + " تومان (ثبت خودکار)."
	_, err := insertTicket(ctx, tx, o.CustomerID, "بازگشت وجه سفارش "+o.OrderNumber, msg, "refund", payload)
	return err
}

type DeliverInput struct {
	OrderID string
	// CashCollected is the assigned courier confirming the money is in hand.
	CashCollected bool
	// Split divides a fare into platform commission and courier payout.
	Split            func(fare int) (commission, payout int)
	CommissionRuleID string
	// ReferralShare is the referrer's cut of a first-trip commission.
	ReferralShare func(referrerRole string, commission int) int
}

type DeliverResult struct {
	Order            *types.Order
	AlreadyDelivered bool
	CashHeld         int
	RefundDue        int
}

// DeliverOrder moves an order to delivered and settles all money for it in one
// transaction. Calling it again for a delivered order changes nothing.
func DeliverOrder(ctx context.Context, pool *pgxpool.Pool, in DeliverInput) (*DeliverResult, error) {
	tx, err := pool.Begin(ctx)
	if err != nil {
		return nil, err
	}
	defer tx.Rollback(ctx)
	o, err := lockOrder(ctx, tx, in.OrderID)
	if err != nil {
		return nil, err
	}
	res := &DeliverResult{Order: o}
	if o.Status == "delivered" {
		res.AlreadyDelivered = true
		if o.CashCollected != nil {
			res.CashHeld = *o.CashCollected
		}
		return res, nil
	}
	if o.Status != "in_transit" || o.CourierID == nil {
		return nil, ErrBadTransition
	}

	fare := Fare(o)
	method := ""
	if o.PaymentMethod != nil {
		method = *o.PaymentMethod
	}
	// Unless the online payment already covers the fare, an unanswered
	// verification means the customer may be asked to pay twice.
	var unanswered string
	var unansweredAmount int
	if covered := o.PaymentStatus == "paid" && method != "cash" && o.PaidAmount != nil && fare-*o.PaidAmount < moneyStep; !covered {
		var hold bool
		if unanswered, unansweredAmount, hold, err = recentUnanswered(ctx, tx, o.ID); err != nil {
			return nil, err
		}
		if hold {
			return nil, ErrPaymentCheckPending
		}
	}
	switch {
	case o.PaymentStatus == "paid" && method != "cash":
		paid, err := paidSoFar(ctx, tx, o)
		if err != nil {
			return nil, err
		}
		if due := fare - paid; due >= moneyStep {
			// The price was raised after the online payment.
			if !in.CashCollected {
				return nil, &PaymentRequiredError{AmountDue: due}
			}
			res.CashHeld = due
		} else if over := paid - fare; over >= moneyStep {
			res.RefundDue = over
			if err := openRefundTicket(ctx, tx, o, over, ""); err != nil {
				return nil, err
			}
		}
	case method == "cash" || in.CashCollected:
		method = "cash"
		res.CashHeld = fare
	default:
		return nil, &PaymentRequiredError{AmountDue: fare}
	}

	if unanswered != "" && res.CashHeld > 0 {
		if err := flagPaymentCheck(ctx, tx, o, "", unansweredAmount, unanswered); err != nil {
			return nil, err
		}
	}

	commission, payout := in.Split(fare)
	if _, err := tx.Exec(ctx, `UPDATE orders
		SET status='delivered', delivered_at=COALESCE(delivered_at, now()), updated_at=now(),
		    payment_status='paid', payment_method=NULLIF($2,'')::payment_method, cash_collected=$3,
		    commission_amount=$4, courier_payout=$5,
		    commission_rule_id=COALESCE(commission_rule_id, NULLIF($6,'')::uuid)
		WHERE id=$1`, o.ID, method, res.CashHeld, commission, payout, in.CommissionRuleID); err != nil {
		return nil, err
	}
	if err := cancelPendingPaymentsTx(ctx, tx, o.ID); err != nil {
		return nil, err
	}

	// The courier is owed the payout and already holds any cash collected.
	net := payout - res.CashHeld
	if net >= 0 {
		err = moveWallet(ctx, tx, *o.CourierID, net, "درآمد سفر "+o.OrderNumber, "earn:"+o.ID, o.ID)
	} else {
		err = moveWallet(ctx, tx, *o.CourierID, net, "کارمزد سفر نقدی "+o.OrderNumber, "fee:"+o.ID, o.ID)
	}
	if err != nil {
		return nil, err
	}

	if err := payFirstTripReferrals(ctx, tx, o, commission, in.ReferralShare); err != nil {
		return nil, err
	}
	if err := tx.Commit(ctx); err != nil {
		return nil, err
	}
	o.Status = "delivered"
	return res, nil
}

func payFirstTripReferrals(ctx context.Context, tx pgx.Tx, o *types.Order, commission int, share func(string, int) int) error {
	if commission <= 0 || share == nil {
		return nil
	}
	for _, p := range []struct{ invitee, column string }{{*o.CourierID, "courier_id"}, {o.CustomerID, "customer_id"}} {
		var delivered int
		if err := tx.QueryRow(ctx, `SELECT count(*)::int FROM orders WHERE `+p.column+`=$1 AND status IN ('delivered','paid','closed')`, p.invitee).Scan(&delivered); err != nil {
			return err
		}
		if delivered != 1 {
			continue
		}
		var referrer, role string
		err := tx.QueryRow(ctx, `SELECT r.id::text, r.role::text FROM users u JOIN users r ON r.id=u.referred_by WHERE u.id=$1`, p.invitee).Scan(&referrer, &role)
		if errors.Is(err, pgx.ErrNoRows) {
			continue
		}
		if err != nil {
			return err
		}
		if err := moveWallet(ctx, tx, referrer, share(role, commission), "سهم معرف از کارمزد سفر اول", "ref:first-trip:"+p.invitee, ""); err != nil {
			return err
		}
	}
	return nil
}

func cancelOrderTx(ctx context.Context, tx pgx.Tx, o *types.Order, reason string) error {
	switch o.Status {
	case "delivered", "paid", "closed", "cancelled":
		return pgx.ErrNoRows
	}
	if _, err := tx.Exec(ctx, `UPDATE orders SET status='cancelled', cancelled_at=COALESCE(cancelled_at, now()),
		cancellation_reason=$2, updated_at=now() WHERE id=$1`, o.ID, reason); err != nil {
		return err
	}
	if err := cancelPendingPaymentsTx(ctx, tx, o.ID); err != nil {
		return err
	}
	if err := cancelOrderOffersTx(ctx, tx, o.ID); err != nil {
		return err
	}
	if o.PaymentStatus == "paid" && (o.PaymentMethod == nil || *o.PaymentMethod != "cash") {
		paid, err := paidSoFar(ctx, tx, o)
		if err != nil {
			return err
		}
		return openRefundTicket(ctx, tx, o, paid, "")
	}
	return nil
}

// CancelOpenOrder cancels an unfinished order, voids pending gateway payments and
// queues a refund when money was already collected online.
func CancelOpenOrder(ctx context.Context, pool *pgxpool.Pool, orderID, reason string) (*types.Order, error) {
	if strings.TrimSpace(reason) == "" {
		reason = "لغو سفارش"
	}
	tx, err := pool.Begin(ctx)
	if err != nil {
		return nil, err
	}
	defer tx.Rollback(ctx)
	o, err := lockOrder(ctx, tx, orderID)
	if err != nil {
		return nil, err
	}
	if err := cancelOrderTx(ctx, tx, o, reason); err != nil {
		return nil, err
	}
	return o, tx.Commit(ctx)
}

// expiryMarker records when automatic expiry was switched on. Orders older than
// it are never expired, so enabling the feature cannot cancel a backlog.
const expiryMarker = "order_expiry_since"

// ForgetExpiryStart is called while expiry is switched off.
func ForgetExpiryStart(ctx context.Context, pool *pgxpool.Pool) error {
	_, err := pool.Exec(ctx, `DELETE FROM app_settings WHERE key=$1`, expiryMarker)
	return err
}

// expirableOrder is what the sweeper may cancel, apart from its age. $2 is the
// expiry marker. The time shown to senders uses the same condition.
const expirableOrder = `status='placed'
	  AND created_at >= (SELECT value::timestamptz FROM app_settings WHERE key=$2)
	  AND payment_status IS DISTINCT FROM 'paid'
	  AND NOT EXISTS (SELECT 1 FROM payments p WHERE p.order_id=orders.id
	      AND (p.status='verified' OR p.unknown_since IS NOT NULL))`

// searchSince is when the current wait for a courier began: a released order
// starts again.
const searchSince = `COALESCE((SELECT d.search_started_at FROM order_dispatch d WHERE d.order_id=orders.id), orders.created_at)`

// SearchDeadlines returns when each of the orders that can still expire will.
func SearchDeadlines(ctx context.Context, pool *pgxpool.Pool, waitMin int, orderIDs []string) (map[string]time.Time, error) {
	rows, err := pool.Query(ctx, `SELECT id::text, `+searchSince+` + make_interval(mins => $1) FROM orders
		WHERE id = ANY($3::uuid[]) AND `+expirableOrder, waitMin, expiryMarker, orderIDs)
	if err != nil {
		return nil, err
	}
	out := map[string]time.Time{}
	var id string
	var at time.Time
	_, err = pgx.ForEachRow(rows, []any{&id, &at}, func() error {
		out[id] = at
		return nil
	})
	return out, err
}

// ExpireUnmatchedOrders cancels orders no courier took within waitMin minutes.
// An order that has been paid for is left for a person to handle.
func ExpireUnmatchedOrders(ctx context.Context, pool *pgxpool.Pool, waitMin int) ([]types.Order, error) {
	if _, err := pool.Exec(ctx, `INSERT INTO app_settings (key, value) VALUES ($1, now()::text)
		ON CONFLICT (key) DO NOTHING`, expiryMarker); err != nil {
		return nil, err
	}
	tx, err := pool.Begin(ctx)
	if err != nil {
		return nil, err
	}
	defer tx.Rollback(ctx)
	rows, err := tx.Query(ctx, `
		UPDATE orders SET status='cancelled', cancelled_at=now(), updated_at=now(),
		       cancellation_reason='سفیری پیدا نشد'
		WHERE created_at < now() - make_interval(mins => $1)
		  AND `+searchSince+` < now() - make_interval(mins => $1) AND `+expirableOrder+`
		RETURNING `+orderColumns, waitMin, expiryMarker)
	if err != nil {
		return nil, err
	}
	out := []types.Order{}
	for rows.Next() {
		o, err := scanOrder(rows)
		if err != nil {
			rows.Close()
			return nil, err
		}
		out = append(out, *o)
	}
	rows.Close()
	if err := rows.Err(); err != nil {
		return nil, err
	}
	ids := make([]string, 0, len(out))
	for _, o := range out {
		if err := cancelPendingPaymentsTx(ctx, tx, o.ID); err != nil {
			return nil, err
		}
		ids = append(ids, o.ID)
	}
	if err := cancelOrderOffersTx(ctx, tx, ids...); err != nil {
		return nil, err
	}
	return out, tx.Commit(ctx)
}

// ApplyCustomerDisputeDecision records the sender's answer to a weight correction.
func ApplyCustomerDisputeDecision(ctx context.Context, pool *pgxpool.Pool, orderID, decision string) error {
	tx, err := pool.Begin(ctx)
	if err != nil {
		return err
	}
	defer tx.Rollback(ctx)
	o, err := lockOrder(ctx, tx, orderID)
	if err != nil {
		return err
	}
	if o.Status != "weight_dispute_pending" {
		return pgx.ErrNoRows
	}
	var revised int
	var resume string
	if err := tx.QueryRow(ctx, `UPDATE weight_disputes SET customer_decision=$1, decided_at=now()
		WHERE order_id=$2 AND customer_decision='pending' RETURNING revised_price::int, COALESCE(order_status, '')`,
		decision, o.ID).Scan(&revised, &resume); err != nil {
		return err
	}
	// A dispute recorded before order_status existed: without a pickup time the
	// courier has not confirmed the pickup yet.
	if resume == "" {
		resume = "picked_up"
		if o.PickedUpAt == nil {
			resume = "matched"
		}
	}
	if decision == "accepted" {
		if _, err := tx.Exec(ctx, `UPDATE orders SET final_price=$1, status=$3::order_status, updated_at=now() WHERE id=$2`, revised, o.ID, resume); err != nil {
			return err
		}
	} else if err := cancelOrderTx(ctx, tx, o, "رد قیمت اصلاح‌شده توسط فرستنده"); err != nil {
		return err
	}
	return tx.Commit(ctx)
}

// FlagWeightDispute records a weight correction and pauses the order. An order
// has one dispute row; a second report returns the pending one. A decided
// dispute of an earlier courier is replaced, so that the courier who has the
// order after a release can report too.
func FlagWeightDispute(ctx context.Context, pool *pgxpool.Pool, d *types.WeightDispute) (created bool, err error) {
	tx, err := pool.Begin(ctx)
	if err != nil {
		return false, err
	}
	defer tx.Rollback(ctx)
	o, err := lockOrder(ctx, tx, d.OrderID)
	if err != nil {
		return false, err
	}
	if o.CourierID == nil || *o.CourierID != d.FlaggedBy {
		return false, ErrBadTransition
	}
	report := *d
	reuse := false
	var decision string
	err = tx.QueryRow(ctx, `SELECT id, original_weight_kg::float8, flagged_weight_kg::float8, original_price::int,
		revised_price::int, customer_decision, flagged_by, created_at FROM weight_disputes WHERE order_id=$1`, o.ID).
		Scan(&d.ID, &d.OriginalWeightKg, &d.FlaggedWeightKg, &d.OriginalPrice, &d.RevisedPrice, &decision, &d.FlaggedBy, &d.CreatedAt)
	switch {
	case err == nil:
		d.CustomerDecision = decision
		if decision == "pending" && o.Status == "weight_dispute_pending" {
			return false, tx.Commit(ctx)
		}
		if decision == "pending" || d.FlaggedBy == report.FlaggedBy {
			return false, ErrBadTransition
		}
		reuse = true
	case !errors.Is(err, pgx.ErrNoRows):
		return false, err
	}
	switch o.Status {
	case "matched", "picked_up", "in_transit":
	default:
		return false, ErrBadTransition
	}
	write := `INSERT INTO weight_disputes
		(order_id, original_weight_kg, flagged_weight_kg, original_price, revised_price, flagged_by, order_status)
		VALUES ($1,$2,$3,$4,$5,$6,$7)`
	if reuse {
		// The order may already carry the price the first report led to.
		*d = report
		d.OriginalWeightKg, d.OriginalPrice, d.DecidedAt = o.DeclaredWeightKg, Fare(o), nil
		write = `UPDATE weight_disputes SET original_weight_kg=$2, flagged_weight_kg=$3, original_price=$4,
			revised_price=$5, flagged_by=$6, order_status=$7, customer_decision='pending', decided_at=NULL,
			created_at=now() WHERE order_id=$1`
	}
	if err := tx.QueryRow(ctx, write+` RETURNING id, customer_decision, created_at`,
		o.ID, d.OriginalWeightKg, d.FlaggedWeightKg, d.OriginalPrice, d.RevisedPrice, d.FlaggedBy, o.Status).
		Scan(&d.ID, &d.CustomerDecision, &d.CreatedAt); err != nil {
		return false, err
	}
	if _, err := tx.Exec(ctx, `UPDATE orders SET status='weight_dispute_pending', updated_at=now() WHERE id=$1`, o.ID); err != nil {
		return false, err
	}
	return true, tx.Commit(ctx)
}

// SetCashPayment records that the sender will pay the courier in cash and voids
// any gateway payment in flight. Only an accepted, unpaid order can take this.
func SetCashPayment(ctx context.Context, pool *pgxpool.Pool, orderID, customerID string) error {
	tx, err := pool.Begin(ctx)
	if err != nil {
		return err
	}
	defer tx.Rollback(ctx)
	o, err := lockOrder(ctx, tx, orderID)
	if err != nil {
		return err
	}
	tag, err := tx.Exec(ctx, `
		UPDATE orders
		SET payment_method='cash', paid_by='sender', payment_status='pending', updated_at=now()
		WHERE id=$1 AND customer_id=$2
		  AND payment_status IS DISTINCT FROM 'paid'
		  AND COALESCE(paid_by, 'sender') = 'sender'
		  AND status IN ('matched','picked_up','weight_dispute_pending','in_transit')`, o.ID, customerID)
	if err != nil {
		return err
	}
	if tag.RowsAffected() == 0 {
		return errors.New("order not payable")
	}
	if err := cancelPendingPaymentsTx(ctx, tx, o.ID); err != nil {
		return err
	}
	return tx.Commit(ctx)
}

// CancelGatewayPayment records that the payer gave up at the gateway.
func CancelGatewayPayment(ctx context.Context, pool *pgxpool.Pool, authority, orderID string) error {
	if _, err := pool.Exec(ctx, `UPDATE payments SET status='cancelled' WHERE authority=$1 AND status='pending'`, authority); err != nil {
		return err
	}
	if orderID == "" {
		return nil
	}
	_, err := pool.Exec(ctx, `UPDATE orders SET payment_status='failed', updated_at=now()
		WHERE id=$1 AND payment_ref_id=$2 AND payment_status IS DISTINCT FROM 'paid' AND payment_method='online'`, orderID, authority)
	return err
}

// CreatePayoutRequest opens a payout ticket for the whole wallet balance.
func CreatePayoutRequest(ctx context.Context, pool *pgxpool.Pool, userID, card, sheba string) (string, int, error) {
	tx, err := pool.Begin(ctx)
	if err != nil {
		return "", 0, err
	}
	defer tx.Rollback(ctx)
	if _, err := tx.Exec(ctx, `SELECT pg_advisory_xact_lock(hashtextextended('payout:' || $1, 0))`, userID); err != nil {
		return "", 0, err
	}
	var open bool
	if err := tx.QueryRow(ctx, `SELECT EXISTS(SELECT 1 FROM support_tickets WHERE user_id=$1 AND kind='payout' AND status<>'closed')`, userID).Scan(&open); err != nil {
		return "", 0, err
	}
	if open {
		return "", 0, ErrPayoutOpen
	}
	_, balance, err := getWallet(ctx, tx, userID)
	if err != nil {
		return "", 0, err
	}
	if balance < moneyStep {
		return "", balance, ErrInsufficientWallet
	}
	payload, _ := json.Marshal(map[string]any{"amount": balance, "cardNumber": card, "sheba": sheba})
	msg := "درخواست تسویه " + strconv.Itoa(balance) + " تومان\nکارت: " + card + "\nشبا: " + sheba
	id, err := insertTicket(ctx, tx, userID, "درخواست تسویه حساب", msg, "payout", payload)
	if err != nil {
		return "", 0, err
	}
	return id, balance, tx.Commit(ctx)
}

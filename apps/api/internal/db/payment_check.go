package db

// Confirming gateway payments, including those whose answer was lost.

import (
	"context"
	"encoding/json"
	"errors"
	"strconv"
	"time"

	"github.com/barrow/api/internal/types"
	"github.com/jackc/pgx/v5"
	"github.com/jackc/pgx/v5/pgxpool"
)

// PaymentCheckLimit is how long an unanswered verification holds back cash. A
// courier waiting at the door must not be stuck longer than this; after it, cash
// is accepted and the case goes to an admin.
const PaymentCheckLimit = 15 * time.Minute

// The background check backs off 1, 2, 4 ... 60 minutes, about seven hours in all.
const maxPaymentChecks = 12

// ErrPaymentCheckPending means an online payment may already have been taken.
var ErrPaymentCheckPending = errors.New("payment check pending")

type GatewayAnswer int

const (
	AnswerUnknown GatewayAnswer = iota // timeout, lost or unreadable reply
	AnswerPaid
	AnswerRejected
)

type VerifyFunc func(authority string, amount int) (refID string, answer GatewayAnswer)

type GatewayOutcome string

const (
	GatewayPaid        GatewayOutcome = "paid"
	GatewayAlreadyPaid GatewayOutcome = "already_paid"
	// GatewayNotNeeded: the order no longer takes an online payment. The gateway
	// is never asked to verify, so it returns the money to the payer.
	GatewayNotNeeded GatewayOutcome = "not_needed"
	GatewayRejected  GatewayOutcome = "rejected"
	GatewayUnknown   GatewayOutcome = "unknown"
	// GatewayToRefund: the money turned out to be taken although it was not
	// needed any more, and a refund has been queued.
	GatewayToRefund GatewayOutcome = "to_refund"
)

type paymentRow struct {
	status, ref            string
	unknownSince, verified *time.Time
}

// lockPayment locks the order, then the payment, the same order delivery uses.
func lockPayment(ctx context.Context, tx pgx.Tx, orderID, authority string) (*types.Order, paymentRow, error) {
	var o *types.Order
	var p paymentRow
	var err error
	if orderID != "" {
		if o, err = lockOrder(ctx, tx, orderID); err != nil {
			return nil, p, err
		}
	}
	err = tx.QueryRow(ctx, `SELECT status, COALESCE(ref_id,''), unknown_since, verified_at FROM payments WHERE authority=$1 FOR UPDATE`, authority).
		Scan(&p.status, &p.ref, &p.unknownSince, &p.verified)
	return o, p, err
}

func paymentUnneeded(o *types.Order) bool {
	if o == nil {
		return false
	}
	cash := o.PaymentMethod != nil && *o.PaymentMethod == "cash"
	return o.Status == "cancelled" || o.Status == "delivered" || o.PaymentStatus == "paid" || cash
}

// ConfirmGatewayPayment verifies one gateway payment and applies it. Before the
// gateway is asked, the payment is durably marked as unknown, so that a lost
// reply, a crash or a failed commit can never look like "not paid". verify runs
// with the order locked.
func ConfirmGatewayPayment(ctx context.Context, pool *pgxpool.Pool, authority string, verify VerifyFunc) (GatewayOutcome, string, error) {
	pre, err := GetPaymentByAuthority(ctx, pool, authority)
	if err != nil {
		return "", "", err
	}
	fresh, done, ref, err := markPaymentUnknown(ctx, pool, pre)
	if err != nil || done != "" {
		return done, ref, err
	}

	tx, err := pool.Begin(ctx)
	if err != nil {
		return "", "", err
	}
	defer tx.Rollback(ctx)
	o, p, err := lockPayment(ctx, tx, pre.OrderID, authority)
	if err != nil {
		return "", "", err
	}
	// Someone else may have got the answer in between.
	if p.verified != nil || p.status == "verified" {
		return GatewayAlreadyPaid, p.ref, nil
	}
	if p.unknownSince == nil {
		if p.status == "failed" {
			return GatewayRejected, "", nil
		}
		return GatewayNotNeeded, "", nil
	}
	if fresh && paymentUnneeded(o) {
		return GatewayNotNeeded, "", dropUnneeded(ctx, tx, authority)
	}

	refID, answer := verify(authority, pre.Amount)
	outcome := GatewayUnknown
	switch answer {
	case AnswerPaid:
		outcome, err = applyPaid(ctx, tx, o, pre, refID)
	case AnswerRejected:
		outcome, err = GatewayRejected, applyRejected(ctx, tx, o, authority)
	default:
		err = scheduleCheck(ctx, tx, o, pre)
	}
	if err != nil {
		return "", "", err
	}
	return outcome, refID, tx.Commit(ctx)
}

// markPaymentUnknown records that the gateway is about to be asked. done is set
// when there is nothing to ask. fresh means no earlier attempt was made.
func markPaymentUnknown(ctx context.Context, pool *pgxpool.Pool, pre *Payment) (fresh bool, done GatewayOutcome, ref string, err error) {
	tx, err := pool.Begin(ctx)
	if err != nil {
		return false, "", "", err
	}
	defer tx.Rollback(ctx)
	o, p, err := lockPayment(ctx, tx, pre.OrderID, pre.Authority)
	if err != nil {
		return false, "", "", err
	}
	if p.verified != nil || p.status == "verified" {
		return false, GatewayAlreadyPaid, p.ref, nil
	}
	fresh = p.unknownSince == nil
	if fresh && paymentUnneeded(o) {
		if err := dropUnneeded(ctx, tx, pre.Authority); err != nil {
			return false, "", "", err
		}
		return false, GatewayNotNeeded, "", nil
	}
	if _, err := tx.Exec(ctx, `UPDATE payments SET unknown_since=COALESCE(unknown_since, now()),
		next_check_at=CASE WHEN unknown_since IS NULL THEN now() + interval '1 minute' ELSE next_check_at END
		WHERE authority=$1`, pre.Authority); err != nil {
		return false, "", "", err
	}
	return fresh, "", "", tx.Commit(ctx)
}

func dropUnneeded(ctx context.Context, tx pgx.Tx, authority string) error {
	if _, err := tx.Exec(ctx, `UPDATE payments SET unknown_since=NULL, next_check_at=NULL,
		status=CASE WHEN status='pending' THEN 'cancelled' ELSE status END WHERE authority=$1`, authority); err != nil {
		return err
	}
	return tx.Commit(ctx)
}

func applyRejected(ctx context.Context, tx pgx.Tx, o *types.Order, authority string) error {
	if _, err := tx.Exec(ctx, `UPDATE payments SET status='failed', unknown_since=NULL, next_check_at=NULL WHERE authority=$1`, authority); err != nil {
		return err
	}
	if o != nil {
		if _, err := tx.Exec(ctx, `UPDATE orders SET payment_status='failed', updated_at=now()
			WHERE id=$1 AND payment_status IS DISTINCT FROM 'paid' AND payment_method='online' AND payment_ref_id=$2`, o.ID, authority); err != nil {
			return err
		}
	}
	return noteCheckResult(ctx, tx, authority, "پرداخت آنلاین انجام نشده بود")
}

// applyPaid records money the gateway has taken. An order that still needs it is
// marked paid, even if cash had been chosen; otherwise it is owed back.
func applyPaid(ctx context.Context, tx pgx.Tx, o *types.Order, pre *Payment, refID string) (GatewayOutcome, error) {
	// One order can hold only one 'verified' row; a second capture keeps its
	// reference and time, and is refunded.
	if _, err := tx.Exec(ctx, `UPDATE payments p SET ref_id=$1, verified_at=now(), unknown_since=NULL, next_check_at=NULL,
		status=CASE WHEN EXISTS(SELECT 1 FROM payments x WHERE x.order_id=p.order_id AND x.status='verified') THEN 'cancelled' ELSE 'verified' END
		WHERE authority=$2`, refID, pre.Authority); err != nil {
		return "", err
	}
	if err := noteCheckResult(ctx, tx, pre.Authority, "پرداخت آنلاین موفق بود"); err != nil {
		return "", err
	}
	if o == nil {
		if pre.Purpose == "wallet_topup" && pre.UserID != "" {
			return GatewayPaid, moveWallet(ctx, tx, pre.UserID, pre.Amount, "شارژ کیف پول", pre.Authority, "")
		}
		return GatewayPaid, nil
	}
	needed := o.Status != "cancelled" && o.Status != "delivered" && o.PaymentStatus != "paid"
	if needed || (o.Status == "cancelled" && o.PaymentStatus != "paid") {
		if _, err := tx.Exec(ctx, `UPDATE orders SET payment_status='paid', payment_method='online',
			payment_ref_id=$1, paid_amount=$2, updated_at=now() WHERE id=$3`, pre.Authority, pre.Amount, o.ID); err != nil {
			return "", err
		}
	}
	if needed {
		return GatewayPaid, nil
	}
	return GatewayToRefund, openRefundTicket(ctx, tx, o, pre.Amount, pre.Authority)
}

// scheduleCheck backs off after an unanswered check that was due, and hands the
// case to an admin when the attempts run out.
func scheduleCheck(ctx context.Context, tx pgx.Tx, o *types.Order, pre *Payment) error {
	var attempts int
	err := tx.QueryRow(ctx, `UPDATE payments SET check_attempts=check_attempts+1,
		next_check_at=CASE WHEN check_attempts+1 >= $2 THEN NULL
			ELSE now() + make_interval(mins => LEAST(60, power(2, check_attempts))::int) END
		WHERE authority=$1 AND next_check_at <= now() RETURNING check_attempts`, pre.Authority, maxPaymentChecks).Scan(&attempts)
	if errors.Is(err, pgx.ErrNoRows) {
		return nil
	}
	if err != nil || attempts < maxPaymentChecks {
		return err
	}
	return flagPaymentCheck(ctx, tx, o, pre.UserID, pre.Amount, pre.Authority)
}

// flagPaymentCheck asks an admin to look at a payment in the gateway panel.
func flagPaymentCheck(ctx context.Context, tx pgx.Tx, o *types.Order, userID string, amount int, authority string) error {
	payload := map[string]any{"amount": amount, "authority": authority}
	subject := "بررسی پرداخت"
	if o != nil {
		userID = o.CustomerID
		payload["orderId"], payload["orderNumber"] = o.ID, o.OrderNumber
		subject += " سفارش " + o.OrderNumber
	}
	if userID == "" {
		return nil
	}
	var exists bool
	if err := tx.QueryRow(ctx, `SELECT EXISTS(SELECT 1 FROM support_tickets WHERE kind='payment_check' AND payload->>'authority'=$1)`, authority).Scan(&exists); err != nil || exists {
		return err
	}
	raw, _ := json.Marshal(payload)
	msg := "نتیجهٔ پرداخت آنلاین به مبلغ " + strconv.Itoa(amount) + " تومان از درگاه دریافت نشد و باید بررسی شود (ثبت خودکار)."
	_, err := insertTicket(ctx, tx, userID, subject, msg, "payment_check", raw)
	return err
}

func noteCheckResult(ctx context.Context, tx pgx.Tx, authority, result string) error {
	_, err := tx.Exec(ctx, `UPDATE support_tickets SET subject=left(subject || ' — ' || $2, 200), updated_at=now()
		WHERE kind='payment_check' AND payload->>'authority'=$1`, authority, result)
	return err
}

// UnansweredPayments lists the payments of an order still waiting for an answer.
func UnansweredPayments(ctx context.Context, pool *pgxpool.Pool, orderID string) ([]string, error) {
	return queryStrings(ctx, pool, `SELECT authority FROM payments WHERE order_id=$1 AND unknown_since IS NOT NULL ORDER BY unknown_since`, orderID)
}

// DuePaymentChecks lists payments the background check should ask about now.
func DuePaymentChecks(ctx context.Context, pool *pgxpool.Pool, limit int) ([]string, error) {
	return queryStrings(ctx, pool, `SELECT authority FROM payments
		WHERE unknown_since IS NOT NULL AND next_check_at <= now() ORDER BY next_check_at LIMIT $1`, limit)
}

func queryStrings(ctx context.Context, pool *pgxpool.Pool, sql string, arg any) ([]string, error) {
	rows, err := pool.Query(ctx, sql, arg)
	if err != nil {
		return nil, err
	}
	return pgx.CollectRows(rows, pgx.RowTo[string])
}

// recentUnanswered returns a payment of the order that is still unanswered, and
// whether it is young enough to hold back cash.
func recentUnanswered(ctx context.Context, q querier, orderID string) (authority string, amount int, hold bool, err error) {
	err = q.QueryRow(ctx, `SELECT authority, amount, unknown_since > now() - make_interval(secs => $2)
		FROM payments WHERE order_id=$1 AND unknown_since IS NOT NULL ORDER BY unknown_since DESC LIMIT 1`,
		orderID, PaymentCheckLimit.Seconds()).Scan(&authority, &amount, &hold)
	if errors.Is(err, pgx.ErrNoRows) {
		return "", 0, false, nil
	}
	return
}

// PaymentCheckHolds reports whether a new payment for the order must wait.
func PaymentCheckHolds(ctx context.Context, pool *pgxpool.Pool, orderID string) (bool, error) {
	_, _, hold, err := recentUnanswered(ctx, pool, orderID)
	return hold, err
}

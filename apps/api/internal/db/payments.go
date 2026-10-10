package db

import (
	"context"
	"errors"

	"github.com/jackc/pgx/v5"
	"github.com/jackc/pgx/v5/pgxpool"
)

type Payment struct {
	ID        string
	OrderID   string
	UserID    string
	Purpose   string
	Authority string
	Amount    int
	Status    string
	RefID     *string
}

func CancelPendingPayments(ctx context.Context, pool *pgxpool.Pool, orderID string) error {
	_, err := pool.Exec(ctx,
		`UPDATE payments SET status='cancelled' WHERE order_id=$1 AND status='pending'`,
		orderID)
	return err
}

func InsertPayment(ctx context.Context, pool *pgxpool.Pool, orderID, authority string, amount int) error {
	_, err := pool.Exec(ctx,
		`INSERT INTO payments (order_id, authority, amount, status) VALUES ($1,$2,$3,'pending')`,
		orderID, authority, amount)
	return err
}

func GetPaymentByAuthority(ctx context.Context, pool *pgxpool.Pool, authority string) (*Payment, error) {
	p := &Payment{}
	var orderID, userID *string
	err := pool.QueryRow(ctx,
		`SELECT id, order_id, user_id, COALESCE(purpose,'order'), authority, amount, status, ref_id
		 FROM payments WHERE authority=$1`,
		authority).Scan(&p.ID, &orderID, &userID, &p.Purpose, &p.Authority, &p.Amount, &p.Status, &p.RefID)
	if err != nil {
		return nil, err
	}
	if orderID != nil {
		p.OrderID = *orderID
	}
	if userID != nil {
		p.UserID = *userID
	}
	return p, nil
}

func InsertTopupPayment(ctx context.Context, pool *pgxpool.Pool, userID, authority string, amount int) error {
	_, err := pool.Exec(ctx,
		`INSERT INTO payments (order_id, user_id, purpose, authority, amount, status)
		 VALUES (NULL,$1,'wallet_topup',$2,$3,'pending')`,
		userID, authority, amount)
	return err
}

func CancelPendingTopups(ctx context.Context, pool *pgxpool.Pool, userID string) error {
	_, err := pool.Exec(ctx,
		`UPDATE payments SET status='cancelled'
		 WHERE user_id=$1 AND purpose='wallet_topup' AND status='pending'`,
		userID)
	return err
}

func MarkPaymentVerified(ctx context.Context, pool *pgxpool.Pool, authority, refID string) error {
	tag, err := pool.Exec(ctx,
		`UPDATE payments SET status='verified', ref_id=$1, verified_at=now()
		 WHERE authority=$2 AND status='pending'`,
		refID, authority)
	if err != nil {
		return err
	}
	if tag.RowsAffected() == 0 {
		return pgx.ErrNoRows
	}
	return nil
}

func MarkPaymentCancelled(ctx context.Context, pool *pgxpool.Pool, authority string) error {
	_, err := pool.Exec(ctx,
		`UPDATE payments SET status='cancelled' WHERE authority=$1 AND status='pending'`,
		authority)
	return err
}

func MarkPaymentFailed(ctx context.Context, pool *pgxpool.Pool, authority string) error {
	_, err := pool.Exec(ctx,
		`UPDATE payments SET status='failed' WHERE authority=$1 AND status='pending'`,
		authority)
	return err
}

func MarkOrderPaid(ctx context.Context, pool *pgxpool.Pool, orderID, authority string) error {
	_, err := pool.Exec(ctx,
		`UPDATE orders SET payment_status='paid', payment_method='online',
		        payment_ref_id=$1, updated_at=now()
		 WHERE id=$2 AND payment_status IS DISTINCT FROM 'paid'`,
		authority, orderID)
	return err
}

func MarkOrderPaymentFailed(ctx context.Context, pool *pgxpool.Pool, orderID string) error {
	_, err := pool.Exec(ctx,
		`UPDATE orders SET payment_status='failed', updated_at=now()
		 WHERE id=$1 AND payment_status IS DISTINCT FROM 'paid'`,
		orderID)
	return err
}

func BindOrderPaymentAuthority(ctx context.Context, pool *pgxpool.Pool, orderID, customerID, authority string) error {
	tag, err := pool.Exec(ctx,
		`UPDATE orders SET payment_ref_id=$1, payment_method='online', payment_status='pending', updated_at=now()
		 WHERE id=$2 AND customer_id=$3 AND payment_status IS DISTINCT FROM 'paid'`,
		authority, orderID, customerID)
	if err != nil {
		return err
	}
	if tag.RowsAffected() == 0 {
		return errors.New("order not payable")
	}
	return nil
}

// SetCashPayment records that the sender will pay the courier in cash.
// Only an accepted, unpaid order can take this choice.
func SetCashPayment(ctx context.Context, pool *pgxpool.Pool, orderID, customerID string) error {
	tag, err := pool.Exec(ctx, `
		UPDATE orders
		SET payment_method='cash', paid_by='sender', payment_status='pending', updated_at=now()
		WHERE id=$1 AND customer_id=$2
		  AND payment_status IS DISTINCT FROM 'paid'
		  AND COALESCE(paid_by, 'sender') = 'sender'
		  AND status IN ('matched','picked_up','weight_dispute_pending','in_transit')
	`, orderID, customerID)
	if err != nil {
		return err
	}
	if tag.RowsAffected() == 0 {
		return errors.New("order not payable")
	}
	return nil
}

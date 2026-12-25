package db

import (
	"context"
	"errors"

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

// BindOrderPaymentAuthority marks the order as being paid online. It refuses
// orders that were settled or cancelled while the gateway was being called.
func BindOrderPaymentAuthority(ctx context.Context, pool *pgxpool.Pool, orderID, customerID, authority string) error {
	tag, err := pool.Exec(ctx,
		`UPDATE orders SET payment_ref_id=$1, payment_method='online', payment_status='pending', updated_at=now()
		 WHERE id=$2 AND customer_id=$3 AND payment_status IS DISTINCT FROM 'paid'
		   AND payment_method IS DISTINCT FROM 'cash' AND status NOT IN ('delivered','cancelled')`,
		authority, orderID, customerID)
	if err != nil {
		return err
	}
	if tag.RowsAffected() == 0 {
		return errors.New("order not payable")
	}
	return nil
}

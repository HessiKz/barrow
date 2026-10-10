package db

import (
	"context"
	"errors"
	"fmt"

	"github.com/barrow/api/internal/types"
	"github.com/jackc/pgx/v5"
	"github.com/jackc/pgx/v5/pgxpool"
)

var ErrInsufficientWallet = errors.New("insufficient wallet")

func GetWallet(ctx context.Context, pool *pgxpool.Pool, userID string) (walletID string, balance int, err error) {
	err = pool.QueryRow(ctx, `SELECT id, balance FROM wallets WHERE user_id=$1`, userID).Scan(&walletID, &balance)
	if err != nil {
		err = pool.QueryRow(ctx, `INSERT INTO wallets (user_id) VALUES ($1) RETURNING id, balance`, userID).Scan(&walletID, &balance)
	}
	return
}

func ListTransactions(ctx context.Context, pool *pgxpool.Pool, walletID string, limit int) ([]types.Transaction, error) {
	rows, err := pool.Query(ctx, `SELECT id, wallet_id, type, amount, description, reference_id, created_at FROM wallet_transactions WHERE wallet_id=$1 ORDER BY created_at DESC LIMIT $2`, walletID, limit)
	if err != nil {
		return nil, err
	}
	defer rows.Close()
	out := []types.Transaction{}
	for rows.Next() {
		var t types.Transaction
		err := rows.Scan(&t.ID, &t.WalletID, &t.Type, &t.Amount, &t.Description, &t.ReferenceID, &t.CreatedAt)
		if err != nil {
			return nil, err
		}
		out = append(out, t)
	}
	return out, nil
}

func AddTransaction(ctx context.Context, pool *pgxpool.Pool, walletID string, amount int, description, ref string) error {
	return creditWallet(ctx, pool, walletID, amount, description, ref, nil)
}

func CreditWalletOnce(ctx context.Context, pool *pgxpool.Pool, userID string, amount int, description, ref string) error {
	if amount <= 0 || ref == "" {
		return errors.New("invalid credit")
	}
	var exists int
	err := pool.QueryRow(ctx, `SELECT 1 FROM wallet_transactions WHERE reference_id=$1 LIMIT 1`, ref).Scan(&exists)
	if err == nil {
		return nil
	}
	if !errors.Is(err, pgx.ErrNoRows) {
		return err
	}
	walletID, _, err := GetWallet(ctx, pool, userID)
	if err != nil {
		return err
	}
	return creditWallet(ctx, pool, walletID, amount, description, ref, nil)
}

func PayOrderFromWallet(ctx context.Context, pool *pgxpool.Pool, o *types.Order) error {
	if o == nil {
		return errors.New("missing order")
	}
	amount := o.QuotedPrice
	if o.FinalPrice != nil && *o.FinalPrice > 0 {
		amount = *o.FinalPrice
	}
	if amount <= 0 {
		return errors.New("invalid amount")
	}
	walletID, _, err := GetWallet(ctx, pool, o.CustomerID)
	if err != nil {
		return err
	}
	tx, err := pool.Begin(ctx)
	if err != nil {
		return err
	}
	defer tx.Rollback(ctx)

	var balance int
	if err := tx.QueryRow(ctx, `SELECT balance::int FROM wallets WHERE id=$1 FOR UPDATE`, walletID).Scan(&balance); err != nil {
		return err
	}
	if balance < amount {
		return ErrInsufficientWallet
	}
	if _, err := tx.Exec(ctx, `UPDATE wallets SET balance=balance-$1 WHERE id=$2`, amount, walletID); err != nil {
		return err
	}
	ref := "order:" + o.ID
	desc := "پرداخت سفارش " + o.OrderNumber
	if _, err := tx.Exec(ctx, `INSERT INTO wallet_transactions (wallet_id, type, amount, description, reference_id, order_id) VALUES ($1,'debit',$2,$3,$4,$5)`,
		walletID, amount, desc, ref, o.ID); err != nil {
		return err
	}
	tag, err := tx.Exec(ctx, `
		UPDATE orders
		SET payment_status='paid', payment_method='wallet', payment_ref_id=$1, paid_by='sender', updated_at=now()
		WHERE id=$2 AND customer_id=$3 AND payment_status IS DISTINCT FROM 'paid'`,
		ref, o.ID, o.CustomerID)
	if err != nil {
		return err
	}
	if tag.RowsAffected() == 0 {
		return errors.New("order not payable")
	}
	return tx.Commit(ctx)
}

func creditWallet(ctx context.Context, pool *pgxpool.Pool, walletID string, amount int, description, ref string, orderID *string) error {
	if amount <= 0 {
		return fmt.Errorf("invalid amount")
	}
	tx, err := pool.Begin(ctx)
	if err != nil {
		return err
	}
	defer tx.Rollback(ctx)
	if _, err := tx.Exec(ctx, `UPDATE wallets SET balance=balance+$1 WHERE id=$2`, amount, walletID); err != nil {
		return err
	}
	if _, err := tx.Exec(ctx, `INSERT INTO wallet_transactions (wallet_id, type, amount, description, reference_id, order_id) VALUES ($1,'credit',$2,$3,$4,$5)`,
		walletID, amount, description, ref, orderID); err != nil {
		return err
	}
	return tx.Commit(ctx)
}

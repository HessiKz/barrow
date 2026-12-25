package db

import (
	"context"
	"errors"

	"github.com/barrow/api/internal/types"
	"github.com/jackc/pgx/v5"
	"github.com/jackc/pgx/v5/pgconn"
	"github.com/jackc/pgx/v5/pgxpool"
)

var ErrInsufficientWallet = errors.New("insufficient wallet")

type querier interface {
	QueryRow(ctx context.Context, sql string, args ...any) pgx.Row
	Exec(ctx context.Context, sql string, args ...any) (pgconn.CommandTag, error)
}

// GetWallet returns the user's wallet, creating it on first use.
func GetWallet(ctx context.Context, pool *pgxpool.Pool, userID string) (string, int, error) {
	return getWallet(ctx, pool, userID)
}

func getWallet(ctx context.Context, q querier, userID string) (walletID string, balance int, err error) {
	if _, err = q.Exec(ctx, `INSERT INTO wallets (user_id) VALUES ($1) ON CONFLICT (user_id) DO NOTHING`, userID); err != nil {
		return
	}
	err = q.QueryRow(ctx, `SELECT id, balance::int FROM wallets WHERE user_id=$1`, userID).Scan(&walletID, &balance)
	return
}

// moveWallet records one signed movement under a unique reference and applies it
// to the balance. A reference that already exists is a no-op. It must run inside
// the caller's transaction.
func moveWallet(ctx context.Context, tx pgx.Tx, userID string, delta int, description, ref, orderID string) error {
	if delta == 0 {
		return nil
	}
	if ref == "" {
		return errors.New("wallet movement needs a reference")
	}
	walletID, _, err := getWallet(ctx, tx, userID)
	if err != nil {
		return err
	}
	kind, amount := "credit", delta
	if delta < 0 {
		kind, amount = "debit", -delta
	}
	tag, err := tx.Exec(ctx, `INSERT INTO wallet_transactions (wallet_id, type, amount, description, reference_id, order_id)
		VALUES ($1,$2,$3,$4,$5,NULLIF($6,'')::uuid) ON CONFLICT DO NOTHING`,
		walletID, kind, amount, description, ref, orderID)
	if err != nil || tag.RowsAffected() == 0 {
		return err
	}
	_, err = tx.Exec(ctx, `UPDATE wallets SET balance=balance+$1 WHERE id=$2`, delta, walletID)
	return err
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
	return out, rows.Err()
}

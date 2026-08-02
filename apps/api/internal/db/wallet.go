package db

import (
	"context"

	"github.com/barrow/api/internal/types"
	"github.com/jackc/pgx/v5/pgxpool"
)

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
	tx, err := pool.Begin(ctx)
	if err != nil {
		return err
	}
	defer tx.Rollback(ctx)
	_, err = tx.Exec(ctx, `UPDATE wallets SET balance=balance+$1 WHERE id=$2`, amount, walletID)
	if err != nil {
		return err
	}
	_, err = tx.Exec(ctx, `INSERT INTO wallet_transactions (wallet_id, type, amount, description, reference_id) VALUES ($1,$2,$3,$4,$5)`,
		walletID, "credit", amount, description, ref)
	if err != nil {
		return err
	}
	return tx.Commit(ctx)
}

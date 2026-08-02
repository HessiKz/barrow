package db

import (
	"context"
	"time"

	"github.com/barrow/api/internal/types"
	"github.com/jackc/pgx/v5"
	"github.com/jackc/pgx/v5/pgxpool"
)

func InsertOtp(ctx context.Context, pool *pgxpool.Pool, o *types.OtpCode) error {
	_, err := pool.Exec(ctx,
		`INSERT INTO otp_codes (phone, code, purpose, expires_at) VALUES ($1,$2,$3,$4)`,
		o.Phone, o.Code, o.Purpose, o.ExpiresAt)
	return err
}

func GetRecentOtpCount(ctx context.Context, pool *pgxpool.Pool, phone string, since time.Time) (int, error) {
	var count int
	err := pool.QueryRow(ctx,
		`SELECT count(*) FROM otp_codes WHERE phone=$1 AND created_at>=$2`, phone, since).Scan(&count)
	return count, err
}

func VerifyOtp(ctx context.Context, pool *pgxpool.Pool, phone, code, purpose string) (*types.OtpCode, error) {
	row := pool.QueryRow(ctx,
		`SELECT id, phone, code, purpose, attempts, expires_at, consumed, created_at
		 FROM otp_codes WHERE phone=$1 AND purpose=$2 AND consumed=false
		 ORDER BY created_at DESC LIMIT 1`, phone, purpose)
	o := &types.OtpCode{}
	err := row.Scan(&o.ID, &o.Phone, &o.Code, &o.Purpose, &o.Attempts, &o.ExpiresAt, &o.Consumed, &o.CreatedAt)
	if err != nil {
		return nil, err
	}
	if o.Attempts >= 5 {
		return nil, pgx.ErrNoRows
	}
	if time.Now().After(o.ExpiresAt) {
		return nil, pgx.ErrNoRows
	}
	if o.Code != code {
		pool.Exec(ctx, `UPDATE otp_codes SET attempts=attempts+1 WHERE id=$1`, o.ID)
		return nil, pgx.ErrNoRows
	}
	pool.Exec(ctx, `UPDATE otp_codes SET consumed=true, attempts=attempts+1 WHERE id=$1`, o.ID)
	return o, nil
}

func ClearConsumedOtps(ctx context.Context, pool *pgxpool.Pool) error {
	_, err := pool.Exec(ctx, `DELETE FROM otp_codes WHERE consumed=true OR expires_at<now()`)
	return err
}

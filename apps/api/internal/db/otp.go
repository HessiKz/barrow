package db

import (
	"context"
	"crypto/hmac"
	"errors"
	"time"

	"github.com/barrow/api/internal/services/otp"
	"github.com/jackc/pgx/v5"
	"github.com/jackc/pgx/v5/pgxpool"
)

// OTPStore keeps one-time codes in otp_codes so they survive restarts.
type OTPStore struct{ Pool *pgxpool.Pool }

func (s OTPStore) Issue(ctx context.Context, k otp.Key, code string, limit bool) (string, error) {
	tx, err := s.Pool.Begin(ctx)
	if err != nil {
		return "", err
	}
	defer tx.Rollback(ctx)
	// Serialise requests for one phone so parallel calls cannot pass the limit.
	if _, err := tx.Exec(ctx, `SELECT pg_advisory_xact_lock(hashtextextended('otp:' || $1, 0))`, k.Phone); err != nil {
		return "", err
	}
	if limit {
		var n int
		if err := tx.QueryRow(ctx, `SELECT count(*) FROM otp_codes WHERE phone=$1 AND created_at > now() - make_interval(secs => $2)`,
			k.Phone, otp.RateWindow.Seconds()).Scan(&n); err != nil {
			return "", err
		}
		if n >= otp.RateLimit {
			return "", otp.ErrRateLimited
		}
	}
	var id string
	if err := tx.QueryRow(ctx, `INSERT INTO otp_codes (phone, code, purpose, user_id, expires_at)
		VALUES ($1,$2,$3::otp_purpose,NULLIF($4,'')::uuid, now() + make_interval(secs => $5)) RETURNING id`,
		k.Phone, otp.Hash(k.Phone, k.Purpose, code), k.Purpose, k.UserID, otp.CodeExpiry.Seconds()).Scan(&id); err != nil {
		return "", err
	}
	return id, tx.Commit(ctx)
}

func (s OTPStore) Remove(ctx context.Context, id string) error {
	_, err := s.Pool.Exec(ctx, `DELETE FROM otp_codes WHERE id=$1 AND consumed=false`, id)
	return err
}

func (s OTPStore) Verify(ctx context.Context, k otp.Key, code string) error {
	const latest = `SELECT id FROM otp_codes
		WHERE phone=$1 AND purpose::text=$2 AND COALESCE(user_id::text,'')=$3
		ORDER BY created_at DESC LIMIT 1`
	var id, hash string
	// Counting the attempt and reading the hash is one statement, so parallel
	// guesses cannot exceed the cap.
	err := s.Pool.QueryRow(ctx, `UPDATE otp_codes SET attempts=attempts+1
		WHERE id=(`+latest+`) AND consumed=false AND attempts < $4 AND expires_at > now() RETURNING id, code`,
		k.Phone, k.Purpose, k.UserID, otp.MaxAttempts).Scan(&id, &hash)
	if errors.Is(err, pgx.ErrNoRows) {
		var expired, used bool
		err = s.Pool.QueryRow(ctx, `SELECT expires_at <= now(), consumed FROM otp_codes WHERE id=(`+latest+`)`,
			k.Phone, k.Purpose, k.UserID).Scan(&expired, &used)
		switch {
		case errors.Is(err, pgx.ErrNoRows) || used:
			return otp.ErrNoCode
		case err != nil:
			return err
		case expired:
			return otp.ErrExpired
		}
		return otp.ErrTooMany
	}
	if err != nil {
		return err
	}
	if !hmac.Equal([]byte(hash), []byte(otp.Hash(k.Phone, k.Purpose, code))) {
		return otp.ErrWrongCode
	}
	tag, err := s.Pool.Exec(ctx, `UPDATE otp_codes SET consumed=true, verified_at=now() WHERE id=$1 AND consumed=false`, id)
	if err != nil {
		return err
	}
	if tag.RowsAffected() == 0 {
		return otp.ErrNoCode
	}
	return nil
}

func (s OTPStore) VerifiedSince(ctx context.Context, userID, phone, purpose string, since time.Time) (bool, error) {
	var ok bool
	err := s.Pool.QueryRow(ctx, `SELECT EXISTS(SELECT 1 FROM otp_codes
		WHERE user_id=$1 AND phone=$2 AND purpose::text=$3 AND verified_at >= $4)`,
		userID, phone, purpose, since).Scan(&ok)
	return ok, err
}

// PurgeOTPs deletes codes too old to matter for rate limits or consent.
func PurgeOTPs(ctx context.Context, pool *pgxpool.Pool) error {
	_, err := pool.Exec(ctx, `DELETE FROM otp_codes WHERE created_at < now() - interval '24 hours'`)
	return err
}

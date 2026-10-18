package db

import (
	"context"
	"errors"
	"strings"

	"github.com/jackc/pgx/v5"
	"github.com/jackc/pgx/v5/pgxpool"
)

var ErrReferralTaken = errors.New("referral already claimed")

func makeReferralCode(userID string) string {
	s := strings.ToUpper(strings.ReplaceAll(userID, "-", ""))
	if len(s) < 8 {
		s += "BARROWXX"
	}
	return s[len(s)-8:]
}

func EnsureReferralCode(ctx context.Context, pool *pgxpool.Pool, userID string) (string, error) {
	var code *string
	if err := pool.QueryRow(ctx, `SELECT referral_code FROM users WHERE id=$1`, userID).Scan(&code); err != nil {
		return "", err
	}
	if code != nil && strings.TrimSpace(*code) != "" {
		return strings.ToUpper(*code), nil
	}
	generated := makeReferralCode(userID)
	for i := 0; i < 5; i++ {
		tag, err := pool.Exec(ctx, `UPDATE users SET referral_code=$1 WHERE id=$2 AND (referral_code IS NULL OR referral_code='')`, generated, userID)
		if err != nil {
			if strings.Contains(err.Error(), "users_referral_code") {
				generated = makeReferralCode(userID + generated)
				continue
			}
			return "", err
		}
		if tag.RowsAffected() == 0 {
			if err := pool.QueryRow(ctx, `SELECT referral_code FROM users WHERE id=$1`, userID).Scan(&code); err == nil && code != nil {
				return strings.ToUpper(*code), nil
			}
		}
		return generated, nil
	}
	return generated, nil
}

func UserByReferralCode(ctx context.Context, pool *pgxpool.Pool, code string) (id, role string, err error) {
	err = pool.QueryRow(ctx, `SELECT id::text, role::text FROM users WHERE referral_code=$1`, code).Scan(&id, &role)
	if errors.Is(err, pgx.ErrNoRows) {
		return "", "", pgx.ErrNoRows
	}
	return
}

func LookupPhoneReferral(ctx context.Context, pool *pgxpool.Pool, phone string) (found, locked bool, ownCode string, err error) {
	var referred *string
	var code *string
	err = pool.QueryRow(ctx, `SELECT referred_by::text, referral_code FROM users WHERE phone=$1`, phone).Scan(&referred, &code)
	if errors.Is(err, pgx.ErrNoRows) {
		return false, false, "", nil
	}
	if err != nil {
		return false, false, "", err
	}
	if code != nil {
		ownCode = strings.ToUpper(strings.TrimSpace(*code))
	}
	return true, referred != nil && strings.TrimSpace(*referred) != "", ownCode, nil
}

func ReferralClaimedBy(ctx context.Context, pool *pgxpool.Pool, userID string) (string, error) {
	var referrer *string
	err := pool.QueryRow(ctx, `SELECT referred_by::text FROM users WHERE id=$1`, userID).Scan(&referrer)
	if err != nil {
		return "", err
	}
	if referrer == nil {
		return "", nil
	}
	return *referrer, nil
}

func ClaimReferral(ctx context.Context, pool *pgxpool.Pool, inviteeID, referrerID string) error {
	tag, err := pool.Exec(ctx, `UPDATE users SET referred_by=$1 WHERE id=$2 AND referred_by IS NULL`, referrerID, inviteeID)
	if err != nil {
		return err
	}
	if tag.RowsAffected() == 0 {
		return ErrReferralTaken
	}
	return nil
}

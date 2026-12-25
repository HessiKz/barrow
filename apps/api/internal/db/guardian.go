package db

import (
	"context"
	"time"

	"github.com/jackc/pgx/v5/pgxpool"
)

type GuardianConsent struct {
	ID                 int64     `json:"id"`
	UserID             string    `json:"userId"`
	GuardianFullName   string    `json:"guardianFullName"`
	GuardianNationalID *string   `json:"guardianNationalId"`
	GuardianMobile     string    `json:"guardianMobile"`
	OtpVerified        bool      `json:"otpVerified"`
	LetterURL          *string   `json:"letterUrl"`
	CreatedAt          time.Time `json:"createdAt"`
}

// UpsertGuardianConsent creates or replaces the guardian consent row for a user.
func UpsertGuardianConsent(
	ctx context.Context,
	pool *pgxpool.Pool,
	userID, fullName string,
	nationalID *string,
	mobile string,
	otpVerified bool,
	letterURL *string,
) (*GuardianConsent, error) {
	var existing int64
	err := pool.QueryRow(ctx, `SELECT id FROM guardian_consents WHERE user_id=$1`, userID).Scan(&existing)
	if err == nil {
		_, uerr := pool.Exec(ctx, `
			UPDATE guardian_consents
			SET guardian_full_name=$2, guardian_national_id=$3, guardian_mobile=$4,
			    otp_verified=$5, letter_url=COALESCE($6, letter_url), updated_at=now()
			WHERE user_id=$1`,
			userID, fullName, nationalID, mobile, otpVerified, letterURL)
		if uerr != nil {
			return nil, uerr
		}
		return GetGuardianConsent(ctx, pool, userID)
	}

	_, ierr := pool.Exec(ctx, `
		INSERT INTO guardian_consents
			(user_id, guardian_full_name, guardian_national_id, guardian_mobile, otp_verified, letter_url)
		VALUES ($1,$2,$3,$4,$5,$6)`,
		userID, fullName, nationalID, mobile, otpVerified, letterURL)
	if ierr != nil {
		return nil, ierr
	}
	return GetGuardianConsent(ctx, pool, userID)
}

func GetGuardianConsent(ctx context.Context, pool *pgxpool.Pool, userID string) (*GuardianConsent, error) {
	var g GuardianConsent
	err := pool.QueryRow(ctx, `
		SELECT id, user_id, guardian_full_name, guardian_national_id, guardian_mobile,
		       otp_verified, letter_url, created_at
		FROM guardian_consents WHERE user_id=$1`, userID).
		Scan(&g.ID, &g.UserID, &g.GuardianFullName, &g.GuardianNationalID, &g.GuardianMobile,
			&g.OtpVerified, &g.LetterURL, &g.CreatedAt)
	if err != nil {
		return nil, err
	}
	return &g, nil
}

func SaveUserBirthDate(ctx context.Context, pool *pgxpool.Pool, userID string, birthDate time.Time) error {
	_, err := pool.Exec(ctx, `UPDATE users SET birth_date=$1 WHERE id=$2`, birthDate, userID)
	return err
}

func GetUserBirthDate(ctx context.Context, pool *pgxpool.Pool, userID string) (*time.Time, error) {
	var bd *time.Time
	if err := pool.QueryRow(ctx, `SELECT birth_date FROM users WHERE id=$1`, userID).Scan(&bd); err != nil {
		return nil, err
	}
	return bd, nil
}

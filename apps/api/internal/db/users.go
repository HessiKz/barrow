package db

import (
	"context"

	"github.com/barrow/api/internal/types"
	"github.com/jackc/pgx/v5/pgxpool"
)

func GetUser(ctx context.Context, pool *pgxpool.Pool, phone string) (*types.User, error) {
	row := pool.QueryRow(ctx, `SELECT id, phone, role, full_name, is_active, phone_verified, created_at FROM users WHERE phone = $1`, phone)
	u := &types.User{}
	err := row.Scan(&u.ID, &u.Phone, &u.Role, &u.FullName, &u.IsActive, &u.PhoneVerified, &u.CreatedAt)
	if err != nil {
		return nil, err
	}
	return u, nil
}

func GetUserByID(ctx context.Context, pool *pgxpool.Pool, id string) (*types.User, error) {
	row := pool.QueryRow(ctx, `SELECT id, phone, role, full_name, is_active, phone_verified, created_at FROM users WHERE id = $1`, id)
	u := &types.User{}
	err := row.Scan(&u.ID, &u.Phone, &u.Role, &u.FullName, &u.IsActive, &u.PhoneVerified, &u.CreatedAt)
	if err != nil {
		return nil, err
	}
	return u, nil
}

func CreateUser(ctx context.Context, pool *pgxpool.Pool, u *types.User) error {
	_, err := pool.Exec(ctx,
		`INSERT INTO users (id, phone, role, full_name, is_active, phone_verified) VALUES ($1,$2,$3,$4,$5,$6)`,
		u.ID, u.Phone, u.Role, u.FullName, u.IsActive, u.PhoneVerified)
	return err
}

func GetOrCreateUserByPhone(ctx context.Context, pool *pgxpool.Pool, phone string) (string, error) {
	var id string
	err := pool.QueryRow(ctx, `SELECT id FROM users WHERE phone=$1`, phone).Scan(&id)
	if err == nil {
		return id, nil
	}
	err = pool.QueryRow(ctx,
		`INSERT INTO users (id, phone, role, is_active, phone_verified) VALUES (gen_random_uuid(),$1,'customer',true,true) RETURNING id`,
		phone).Scan(&id)
	if err != nil {
		return "", err
	}
	return id, nil
}

func UpdateUser(ctx context.Context, pool *pgxpool.Pool, u *types.User) error {
	_, err := pool.Exec(ctx,
		`UPDATE users SET full_name=$1, is_active=$2, phone_verified=$3 WHERE id=$4`,
		u.FullName, u.IsActive, u.PhoneVerified, u.ID)
	return err
}

// CourierProfile

func GetCourierProfile(ctx context.Context, pool *pgxpool.Pool, userID string) (*types.CourierProfile, error) {
	row := pool.QueryRow(ctx, `SELECT id, user_id, tier, national_id_photo_url, selfie_photo_url, liveness_video_url,
		national_id_number, foreign_national_code, kyc_status, in_person_verified, approved_by, approved_at,
		rejection_reason, is_online, ST_AsText(current_location), total_trips, rating, created_at, updated_at
		FROM courier_profiles WHERE user_id = $1`, userID)
	p := &types.CourierProfile{}
	err := row.Scan(&p.ID, &p.UserID, &p.Tier, &p.NationalIDPhotoURL, &p.SelfiePhotoURL, &p.LivenessVideoURL,
		&p.NationalIDNumber, &p.ForeignNationalCode, &p.KycStatus, &p.InPersonVerified, &p.ApprovedBy, &p.ApprovedAt,
		&p.RejectionReason, &p.IsOnline, &p.CurrentLocation, &p.TotalTrips, &p.Rating, &p.CreatedAt, &p.UpdatedAt)
	if err != nil {
		return nil, err
	}
	return p, nil
}

func CreateCourierProfile(ctx context.Context, pool *pgxpool.Pool, p *types.CourierProfile) error {
	var loc any
	if p.CurrentLocation != nil {
		loc = *p.CurrentLocation
	}
	_, err := pool.Exec(ctx, `INSERT INTO courier_profiles
		(user_id, tier, national_id_photo_url, selfie_photo_url, liveness_video_url,
		 national_id_number, foreign_national_code, kyc_status, is_online, current_location)
		VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,COALESCE(ST_GeomFromText($10,4326),NULL))`,
		p.UserID, p.Tier, p.NationalIDPhotoURL, p.SelfiePhotoURL, p.LivenessVideoURL,
		p.NationalIDNumber, p.ForeignNationalCode, p.KycStatus, p.IsOnline, loc)
	return err
}

func UpdateKYCStatus(ctx context.Context, pool *pgxpool.Pool, userID string, status string, reason *string, adminID string) error {
	_, err := pool.Exec(ctx,
		`UPDATE courier_profiles SET kyc_status=$1, rejection_reason=$2, approved_by=$3, approved_at=now(), updated_at=now() WHERE user_id=$4`,
		status, reason, adminID, userID)
	return err
}

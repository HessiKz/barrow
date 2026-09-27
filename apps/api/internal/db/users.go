package db

import (
	"context"
	"errors"
	"strconv"
	"strings"

	"github.com/barrow/api/internal/types"
	"github.com/jackc/pgx/v5"
	"github.com/jackc/pgx/v5/pgxpool"
)

// UserAuth is a user row plus the password hash (never JSON-serialized).
type UserAuth struct {
	types.User
	PasswordHash string
}

func scanUserAuth(row pgx.Row) (*UserAuth, error) {
	u := &UserAuth{}
	err := row.Scan(&u.ID, &u.Phone, &u.Role, &u.FullName, &u.IsActive, &u.PhoneVerified, &u.CreatedAt, &u.PasswordHash)
	if err != nil {
		return nil, err
	}
	return u, nil
}

const userAuthSelect = `SELECT id, phone, role, full_name, is_active, phone_verified, created_at, COALESCE(password_hash, '') FROM users`

func GetUserAuthByPhone(ctx context.Context, pool *pgxpool.Pool, phone string) (*UserAuth, error) {
	return scanUserAuth(pool.QueryRow(ctx, userAuthSelect+` WHERE phone = $1`, phone))
}

func GetUserAuthByID(ctx context.Context, pool *pgxpool.Pool, id string) (*UserAuth, error) {
	return scanUserAuth(pool.QueryRow(ctx, userAuthSelect+` WHERE id = $1`, id))
}

func SetUserPasswordHash(ctx context.Context, pool *pgxpool.Pool, userID, hash string) error {
	_, err := pool.Exec(ctx, `UPDATE users SET password_hash=$1 WHERE id=$2`, hash, userID)
	return err
}

func UserHasPassword(ctx context.Context, pool *pgxpool.Pool, userID string) (bool, error) {
	var has bool
	err := pool.QueryRow(ctx, `SELECT COALESCE(password_hash, '') <> '' FROM users WHERE id=$1`, userID).Scan(&has)
	return has, err
}

const userSelect = `SELECT id, phone, role, full_name, is_active, phone_verified, created_at, COALESCE(avatar_url, '') FROM users`

func scanUser(row pgx.Row) (*types.User, error) {
	u := &types.User{}
	err := row.Scan(&u.ID, &u.Phone, &u.Role, &u.FullName, &u.IsActive, &u.PhoneVerified, &u.CreatedAt, &u.AvatarURL)
	if err != nil {
		return nil, err
	}
	return u, nil
}

func GetUser(ctx context.Context, pool *pgxpool.Pool, phone string) (*types.User, error) {
	return scanUser(pool.QueryRow(ctx, userSelect+` WHERE phone = $1`, phone))
}

func GetUserByID(ctx context.Context, pool *pgxpool.Pool, id string) (*types.User, error) {
	return scanUser(pool.QueryRow(ctx, userSelect+` WHERE id = $1`, id))
}

func SetUserAvatar(ctx context.Context, pool *pgxpool.Pool, userID, url string) error {
	_, err := pool.Exec(ctx, `UPDATE users SET avatar_url=$1 WHERE id=$2`, strings.TrimSpace(url), userID)
	return err
}

func CreateUser(ctx context.Context, pool *pgxpool.Pool, u *types.User) error {
	_, err := pool.Exec(ctx,
		`INSERT INTO users (id, phone, role, full_name, is_active, phone_verified) VALUES ($1,$2,$3,$4,$5,$6)`,
		u.ID, u.Phone, u.Role, u.FullName, u.IsActive, u.PhoneVerified)
	return err
}

// GetOrCreateUserByPhone finds a user by phone or creates one with the given role.
// When role is "courier" and the user already exists as customer, the role is upgraded
// so courier-panel login works for phones that first registered as senders.
func GetOrCreateUserByPhone(ctx context.Context, pool *pgxpool.Pool, phone, role string) (string, error) {
	if role == "" {
		role = "customer"
	}
	if role != "customer" && role != "courier" && role != "admin" {
		role = "customer"
	}

	var id string
	var existingRole string
	err := pool.QueryRow(ctx, `SELECT id, role FROM users WHERE phone=$1`, phone).Scan(&id, &existingRole)
	if err == nil {
		if role == "courier" && existingRole == "customer" {
			if _, uerr := pool.Exec(ctx, `UPDATE users SET role='courier', phone_verified=true WHERE id=$1`, id); uerr != nil {
				return "", uerr
			}
		} else if role == "customer" && existingRole == "courier" {
			// Keep courier role — one phone maps to one account; courier can still send parcels later if needed.
		} else if existingRole != role && role != "admin" && existingRole != "admin" {
			// leave role as-is for other cases
		}
		_, _ = pool.Exec(ctx, `UPDATE users SET phone_verified=true WHERE id=$1`, id)
		return id, nil
	}
	if !errors.Is(err, pgx.ErrNoRows) {
		return "", err
	}

	err = pool.QueryRow(ctx,
		`INSERT INTO users (id, phone, role, is_active, phone_verified) VALUES (gen_random_uuid(),$1,$2::user_role,true,true) RETURNING id`,
		phone, role).Scan(&id)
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

func UpdateUserFullName(ctx context.Context, pool *pgxpool.Pool, userID, fullName string) error {
	_, err := pool.Exec(ctx, `UPDATE users SET full_name=$1 WHERE id=$2`, fullName, userID)
	return err
}

func EnsureCourierRole(ctx context.Context, pool *pgxpool.Pool, userID string) error {
	_, err := pool.Exec(ctx, `UPDATE users SET role='courier' WHERE id=$1 AND role <> 'admin'`, userID)
	return err
}

// CourierProfile

const courierProfileSelect = `SELECT id, user_id, tier, national_id_photo_url, selfie_photo_url, liveness_video_url,
		national_id_number, foreign_national_code, kyc_status, in_person_verified, approved_by, approved_at,
		rejection_reason, (is_online AND last_seen_at > now() - interval '` + PresenceWindow + `'), ST_AsText(current_location), total_trips, rating, created_at, updated_at,
		national_id_back_url, birth_cert_photo_url, vehicle_photo_url, vehicle_notes
		FROM courier_profiles`

func scanCourierProfile(row pgx.Row) (*types.CourierProfile, error) {
	p := &types.CourierProfile{}
	err := row.Scan(&p.ID, &p.UserID, &p.Tier, &p.NationalIDPhotoURL, &p.SelfiePhotoURL, &p.LivenessVideoURL,
		&p.NationalIDNumber, &p.ForeignNationalCode, &p.KycStatus, &p.InPersonVerified, &p.ApprovedBy, &p.ApprovedAt,
		&p.RejectionReason, &p.IsOnline, &p.CurrentLocation, &p.TotalTrips, &p.Rating, &p.CreatedAt, &p.UpdatedAt,
		&p.NationalIDBackURL, &p.BirthCertPhotoURL, &p.VehiclePhotoURL, &p.VehicleNotes)
	if err != nil {
		return nil, err
	}
	return p, nil
}

func isRealMedia(s string) bool {
	return s != "" && s != draftPhotoPlaceholder
}

func isRealMediaPtr(p *string) bool {
	return p != nil && isRealMedia(*p)
}

// CourierDocsComplete is true when identity photos, liveness, and (when required) vehicle are present.
func CourierDocsComplete(p *types.CourierProfile) bool {
	if p == nil {
		return false
	}
	if !isRealMedia(p.NationalIDPhotoURL) || !isRealMediaPtr(p.NationalIDBackURL) || !isRealMediaPtr(p.BirthCertPhotoURL) {
		return false
	}
	if !isRealMedia(p.SelfiePhotoURL) || !isRealMediaPtr(p.LivenessVideoURL) {
		return false
	}
	if p.Tier != "on_foot" && !isRealMediaPtr(p.VehiclePhotoURL) {
		return false
	}
	return true
}

func GetCourierProfile(ctx context.Context, pool *pgxpool.Pool, userID string) (*types.CourierProfile, error) {
	return scanCourierProfile(pool.QueryRow(ctx, courierProfileSelect+` WHERE user_id = $1`, userID))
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

const draftPhotoPlaceholder = "draft"

// UpsertCourierIdentity creates or updates identity fields for a courier registration draft.
// Photo columns stay as placeholders until documents are uploaded.
func UpsertCourierIdentity(ctx context.Context, pool *pgxpool.Pool, userID, tier string, nationalID, foreignCode *string) (*types.CourierProfile, error) {
	existing, err := GetCourierProfile(ctx, pool, userID)
	if err != nil && !errors.Is(err, pgx.ErrNoRows) {
		return nil, err
	}
	if errors.Is(err, pgx.ErrNoRows) {
		p := &types.CourierProfile{
			UserID:              userID,
			Tier:                tier,
			NationalIDPhotoURL:  draftPhotoPlaceholder,
			SelfiePhotoURL:      draftPhotoPlaceholder,
			NationalIDNumber:    nationalID,
			ForeignNationalCode: foreignCode,
			KycStatus:           "pending",
			IsOnline:            false,
		}
		if cerr := CreateCourierProfile(ctx, pool, p); cerr != nil {
			return nil, cerr
		}
		return GetCourierProfile(ctx, pool, userID)
	}

	status := existing.KycStatus
	if status == "rejected" || status == "approved" {
		// Re-registration / correction keeps status until final submit resets to pending.
	}
	_, err = pool.Exec(ctx, `
		UPDATE courier_profiles
		SET tier=$2,
		    national_id_number=$3,
		    foreign_national_code=$4,
		    updated_at=now()
		WHERE user_id=$1`,
		userID, tier, nationalID, foreignCode)
	if err != nil {
		return nil, err
	}
	return GetCourierProfile(ctx, pool, userID)
}

type CourierDocPatch struct {
	NationalIDPhoto *string
	NationalIDBack  *string
	BirthCert       *string
	Selfie          *string
	Liveness        *string
	Vehicle         *string
	VehicleNotes    *string
}

func UpdateCourierDocuments(ctx context.Context, pool *pgxpool.Pool, userID string, nationalIDPhoto, selfiePhoto *string, livenessVideo *string) (*types.CourierProfile, error) {
	return PatchCourierDocuments(ctx, pool, userID, CourierDocPatch{
		NationalIDPhoto: nationalIDPhoto,
		Selfie:          selfiePhoto,
		Liveness:        livenessVideo,
	})
}

func PatchCourierDocuments(ctx context.Context, pool *pgxpool.Pool, userID string, patch CourierDocPatch) (*types.CourierProfile, error) {
	_, err := GetCourierProfile(ctx, pool, userID)
	if errors.Is(err, pgx.ErrNoRows) {
		return nil, err
	}
	if err != nil {
		return nil, err
	}

	q := `UPDATE courier_profiles SET updated_at=now()`
	args := []any{userID}
	n := 2
	add := func(col string, val *string) {
		if val == nil {
			return
		}
		q += `, ` + col + `=$` + strconv.Itoa(n)
		args = append(args, *val)
		n++
	}
	add("national_id_photo_url", patch.NationalIDPhoto)
	add("national_id_back_url", patch.NationalIDBack)
	add("birth_cert_photo_url", patch.BirthCert)
	add("selfie_photo_url", patch.Selfie)
	add("liveness_video_url", patch.Liveness)
	add("vehicle_photo_url", patch.Vehicle)
	add("vehicle_notes", patch.VehicleNotes)
	q += ` WHERE user_id=$1`
	if _, err := pool.Exec(ctx, q, args...); err != nil {
		return nil, err
	}
	return GetCourierProfile(ctx, pool, userID)
}

func SubmitCourierKYC(ctx context.Context, pool *pgxpool.Pool, userID string) (*types.CourierProfile, error) {
	p, err := GetCourierProfile(ctx, pool, userID)
	if err != nil {
		return nil, err
	}
	hasNational := p.NationalIDNumber != nil && len(*p.NationalIDNumber) > 0
	hasForeign := p.ForeignNationalCode != nil && len(*p.ForeignNationalCode) > 0
	if !hasNational && !hasForeign {
		return nil, errors.New("national id or foreign code required")
	}

	_, err = pool.Exec(ctx, `
		UPDATE courier_profiles
		SET kyc_status='pending',
		    rejection_reason=NULL,
		    approved_by=NULL,
		    approved_at=NULL,
		    updated_at=now()
		WHERE user_id=$1`, userID)
	if err != nil {
		return nil, err
	}
	return GetCourierProfile(ctx, pool, userID)
}

func UpdateKYCStatus(ctx context.Context, pool *pgxpool.Pool, userID string, status string, reason *string, adminID string) error {
	_, err := pool.Exec(ctx,
		`UPDATE courier_profiles SET kyc_status=$1, rejection_reason=$2, approved_by=$3, approved_at=now(), updated_at=now() WHERE user_id=$4`,
		status, reason, adminID, userID)
	return err
}

// DraftPhotoPlaceholder is the sentinel stored until real KYC media is uploaded.
const DraftPhotoPlaceholder = draftPhotoPlaceholder

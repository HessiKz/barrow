package db

import (
	"context"
	"time"

	"github.com/jackc/pgx/v5/pgxpool"
)

var validKYCStatuses = map[string]bool{
	"pending": true, "approved": true, "rejected": true, "needs_in_person_review": true,
}

func normalizeKYCStatus(s string) string {
	if validKYCStatuses[s] {
		return s
	}
	return ""
}

type KYCQueueItem struct {
	UserID               string    `json:"userId"`
	FullName             *string   `json:"fullName"`
	Phone                string    `json:"phone"`
	Tier                 string    `json:"tier"`
	NationalIDNumber     *string   `json:"nationalIdNumber"`
	ForeignNationalCode  *string   `json:"foreignNationalCode"`
	KYCStatus            string    `json:"kycStatus"`
	NationalIDPhotoURL   string    `json:"nationalIdPhotoUrl"`
	SelfiePhotoURL       string    `json:"selfiePhotoUrl"`
	LivenessVideoURL     *string   `json:"livenessVideoUrl"`
	RegistrationComplete bool      `json:"registrationComplete"`
	UpdatedAt            time.Time `json:"updatedAt"`
}

// ListKYCQueue returns courier profiles joined with users for admin review.
// Empty status = no filter. Ordered newest submission first. Max 100 rows.
func ListKYCQueue(ctx context.Context, pool *pgxpool.Pool, status string) ([]KYCQueueItem, int, error) {
	status = normalizeKYCStatus(status)
	where := ""
	args := []any{}
	if status != "" {
		where = " WHERE cp.kyc_status=$1"
		args = append(args, status)
	}
	rows, err := pool.Query(ctx, `
		SELECT cp.user_id, u.full_name, u.phone, cp.tier::text,
		       cp.national_id_number, cp.foreign_national_code, cp.kyc_status::text,
		       cp.national_id_photo_url, cp.selfie_photo_url, cp.liveness_video_url,
		       cp.updated_at
		FROM courier_profiles cp
		JOIN users u ON u.id = cp.user_id`+where+`
		ORDER BY cp.updated_at DESC
		LIMIT 100`, args...)
	if err != nil {
		return nil, 0, err
	}
	defer rows.Close()

	items := []KYCQueueItem{}
	for rows.Next() {
		var it KYCQueueItem
		var national, selfie string
		if err := rows.Scan(&it.UserID, &it.FullName, &it.Phone, &it.Tier,
			&it.NationalIDNumber, &it.ForeignNationalCode, &it.KYCStatus,
			&national, &selfie, &it.LivenessVideoURL, &it.UpdatedAt); err != nil {
			return nil, 0, err
		}
		it.RegistrationComplete = national != "" && national != DraftPhotoPlaceholder &&
			selfie != "" && selfie != DraftPhotoPlaceholder
		it.NationalIDPhotoURL = national
		it.SelfiePhotoURL = selfie
		items = append(items, it)
	}
	if err := rows.Err(); err != nil {
		return nil, 0, err
	}

	var pending int
	if err := pool.QueryRow(ctx,
		`SELECT COUNT(*) FROM courier_profiles WHERE kyc_status='pending'`).Scan(&pending); err != nil {
		return nil, 0, err
	}
	return items, pending, nil
}

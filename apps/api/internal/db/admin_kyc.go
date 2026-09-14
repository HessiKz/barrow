package db

import (
	"context"
	"time"

	"github.com/barrow/api/internal/types"
	"github.com/jackc/pgx/v5/pgxpool"
)

// minorTopAge mirrors the handlers policy: below this age the courier is a minor.
const minorTopAge = 18

func isMinorAt(bd time.Time) bool {
	now := time.Now()
	age := now.Year() - bd.Year()
	if now.YearDay() < bd.YearDay() {
		age--
	}
	return age < minorTopAge
}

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
	UserID               string           `json:"userId"`
	FullName             *string          `json:"fullName"`
	Phone                string           `json:"phone"`
	Tier                 string           `json:"tier"`
	NationalIDNumber     *string          `json:"nationalIdNumber"`
	ForeignNationalCode  *string          `json:"foreignNationalCode"`
	KYCStatus            string           `json:"kycStatus"`
	NationalIDPhotoURL   string           `json:"nationalIdPhotoUrl"`
	NationalIDBackURL    *string          `json:"nationalIdBackUrl"`
	BirthCertPhotoURL    *string          `json:"birthCertPhotoUrl"`
	SelfiePhotoURL       string           `json:"selfiePhotoUrl"`
	LivenessVideoURL     *string          `json:"livenessVideoUrl"`
	VehiclePhotoURL      *string          `json:"vehiclePhotoUrl"`
	VehicleNotes         *string          `json:"vehicleNotes"`
	RegistrationComplete bool             `json:"registrationComplete"`
	BirthDate            *string          `json:"birthDate"`
	IsMinor              bool             `json:"isMinor"`
	Guardian             *GuardianConsent `json:"guardian"`
	UpdatedAt            time.Time        `json:"updatedAt"`
}

// ListKYCQueue returns courier profiles joined with users (and guardian consent
// for minors) for admin review. Empty status = no filter. Ordered newest first.
func ListKYCQueue(ctx context.Context, pool *pgxpool.Pool, status string) ([]KYCQueueItem, int, error) {
	status = normalizeKYCStatus(status)
	where := ""
	args := []any{}
	if status != "" {
		where = " WHERE cp.kyc_status=$1"
		args = append(args, status)
	}
	// LEFT JOIN guardian_consents leaves otp_verified NULL for adult couriers;
	// COALESCE so pgx can scan into bool (NULL → false).
	rows, err := pool.Query(ctx, `
		SELECT cp.user_id, u.full_name, u.phone, cp.tier::text,
		       cp.national_id_number, cp.foreign_national_code, cp.kyc_status::text,
		       cp.national_id_photo_url, cp.national_id_back_url, cp.birth_cert_photo_url,
		       cp.selfie_photo_url, cp.liveness_video_url,
		       cp.vehicle_photo_url, cp.vehicle_notes,
		       u.birth_date,
		       g.guardian_full_name, g.guardian_national_id, g.guardian_mobile,
		       COALESCE(g.otp_verified, false), g.letter_url
		FROM courier_profiles cp
		JOIN users u ON u.id = cp.user_id
		LEFT JOIN guardian_consents g ON g.user_id = cp.user_id`+where+`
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
		var birthDate *time.Time
		var gName, gMobile *string
		var gNationalID, gLetter *string
		var gOtpVerified bool
		if err := rows.Scan(&it.UserID, &it.FullName, &it.Phone, &it.Tier,
			&it.NationalIDNumber, &it.ForeignNationalCode, &it.KYCStatus,
			&national, &it.NationalIDBackURL, &it.BirthCertPhotoURL,
			&selfie, &it.LivenessVideoURL,
			&it.VehiclePhotoURL, &it.VehicleNotes, &birthDate,
			&gName, &gNationalID, &gMobile, &gOtpVerified, &gLetter); err != nil {
			return nil, 0, err
		}
		it.NationalIDPhotoURL = national
		it.SelfiePhotoURL = selfie
		it.RegistrationComplete = CourierDocsComplete(&types.CourierProfile{
			Tier:               it.Tier,
			NationalIDPhotoURL: national,
			NationalIDBackURL:  it.NationalIDBackURL,
			BirthCertPhotoURL:  it.BirthCertPhotoURL,
			SelfiePhotoURL:     selfie,
			LivenessVideoURL:   it.LivenessVideoURL,
			VehiclePhotoURL:    it.VehiclePhotoURL,
		})
		if birthDate != nil {
			iso := birthDate.Format("2006-01-02")
			it.BirthDate = &iso
			it.IsMinor = isMinorAt(*birthDate)
		}
		if gName != nil && gMobile != nil {
			it.Guardian = &GuardianConsent{
				UserID:             it.UserID,
				GuardianFullName:   *gName,
				GuardianNationalID: gNationalID,
				GuardianMobile:     *gMobile,
				OtpVerified:        gOtpVerified,
				LetterURL:          gLetter,
			}
		}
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

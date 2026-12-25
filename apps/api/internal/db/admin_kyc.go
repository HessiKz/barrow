package db

import (
	"context"
	"time"

	"github.com/barrow/api/internal/types"
	"github.com/jackc/pgx/v5"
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

// validKYCStatuses are the queue's status filters: the stored ones, and
// "incomplete" for unfinished registrations.
var validKYCStatuses = map[string]bool{
	"pending": true, "approved": true, "rejected": true, "needs_in_person_review": true, "incomplete": true,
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
	Submitted            bool             `json:"submitted"`
	SubmittedAt          *time.Time       `json:"submittedAt"`
}

// ListKYCQueue returns courier profiles joined with users (and guardian consent
// for minors) for admin review, with the number of matches and of profiles
// waiting for review. Unfinished registrations are listed only with
// status=incomplete. An unknown status means no status filter.
func ListKYCQueue(ctx context.Context, pool *pgxpool.Pool, p ListParams) ([]KYCQueueItem, int, int, error) {
	l := &listQuery{
		from: `courier_profiles cp
		JOIN users u ON u.id = cp.user_id
		LEFT JOIN guardian_consents g ON g.user_id = cp.user_id`,
		defaultSort: "updatedAt", tie: "cp.user_id",
		sorts: map[string]string{"updatedAt": "cp.updated_at", "name": "2"},
	}
	status := normalizeKYCStatus(p.Filters.Get("status"))
	l.kycFilter(status)
	if status != "incomplete" {
		l.where = append(l.where, submittedKYC)
	}
	l.where = append(l.where, liveUser)
	l.equal(p, "tier", "cp.tier::text")
	l.search(p.Q, "u.phone", "u.full_name")
	// LEFT JOIN guardian_consents leaves otp_verified NULL for adult couriers;
	// COALESCE so pgx can scan into bool (NULL → false).
	l.cols = `cp.user_id, u.full_name, u.phone, cp.tier::text,
		       cp.national_id_number, cp.foreign_national_code, cp.kyc_status::text,
		       cp.national_id_photo_url, cp.national_id_back_url, cp.birth_cert_photo_url,
		       cp.selfie_photo_url, cp.liveness_video_url,
		       cp.vehicle_photo_url, cp.vehicle_notes,
		       u.birth_date,
		       g.guardian_full_name, g.guardian_national_id, g.guardian_mobile,
		       COALESCE(g.otp_verified, false), g.letter_url, ` + submittedKYC + `, cp.submitted_at`
	items := []KYCQueueItem{}
	total, err := l.run(ctx, pool, p, "cp.updated_at", func(rows pgx.Rows) error {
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
			&gName, &gNationalID, &gMobile, &gOtpVerified, &gLetter, &it.Submitted, &it.SubmittedAt); err != nil {
			return err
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
		return nil
	})
	if err != nil {
		return nil, 0, 0, err
	}

	var pending int
	if err := pool.QueryRow(ctx,
		`SELECT COUNT(*) FROM `+profileUsers+` WHERE `+liveUser+` AND `+pendingReview).Scan(&pending); err != nil {
		return nil, 0, 0, err
	}
	return items, total, pending, nil
}

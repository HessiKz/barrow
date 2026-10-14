package handlers

import (
	"context"
	"encoding/json"
	"errors"
	"log"
	"net/http"
	"os"
	"regexp"
	"strings"
	"time"

	"github.com/barrow/api/internal/db"
	"github.com/barrow/api/internal/services/kavenegar"
	"github.com/barrow/api/internal/services/otp"
	"github.com/barrow/api/internal/services/smsir"
	"github.com/golang-jwt/jwt/v5"
	"github.com/jackc/pgx/v5"
)

var phoneRE = regexp.MustCompile(`^09\d{9}$`)

type otpRequest struct {
	Phone   string `json:"phone"`
	Purpose string `json:"purpose"`
	Role    string `json:"role"`
}

type otpVerify struct {
	Phone        string `json:"phone"`
	Code         string `json:"code"`
	Purpose      string `json:"purpose"`
	Role         string `json:"role"`
	ReferralCode string `json:"referralCode"`
}

func writeJSON(w http.ResponseWriter, status int, v any) {
	w.Header().Set("Content-Type", "application/json")
	w.WriteHeader(status)
	json.NewEncoder(w).Encode(v)
}

func writeErr(w http.ResponseWriter, status int, msg string) {
	writeJSON(w, status, map[string]string{"error": msg})
}

func RequestOTP(w http.ResponseWriter, r *http.Request) {
	if r.Method != http.MethodPost {
		writeErr(w, 405, "این درخواست مجاز نیست")
		return
	}

	var body otpRequest
	if err := json.NewDecoder(r.Body).Decode(&body); err != nil {
		writeErr(w, 400, "درخواست نامعتبر است")
		return
	}

	if !phoneRE.MatchString(body.Phone) {
		writeErr(w, 400, "شماره موبایل معتبر نیست")
		return
	}

	if body.Purpose != "registration" && body.Purpose != "login" && body.Purpose != "guardian_consent" {
		writeErr(w, 400, "نوع درخواست نامعتبر است")
		return
	}

	count := otp.DefaultStore.GetRecentCount(body.Phone, time.Now().Add(-1*time.Hour))
	if os.Getenv("OTP_DISABLE_RATE") != "1" && count >= 3 {
		writeErr(w, 429, "دفعات ارسال کد بیش از حد است. کمی بعد دوباره تلاش کنید")
		return
	}

	code := otp.GenerateOTP()
	otp.DefaultStore.Insert(body.Phone, code, body.Purpose, time.Now().Add(2*time.Minute))

	// Dev OTP short-circuits live SMS so a known code (OTP_DEV_CODE) can be used.
	if os.Getenv("OTP_DEV_CODE") == "" {
		if smsir.Configured() {
			if err := smsir.SendOTP(r.Context(), body.Phone, code); err != nil {
				log.Printf("smsir send failed: %v", err)
				writeErr(w, http.StatusBadGateway, smsir.UserMessage(err))
				return
			}
		} else if err := kavenegar.SendOTP(body.Phone, code); err != nil {
			log.Printf("kavenegar send failed (dev continues): %v", err)
		}
	}

	writeJSON(w, 200, map[string]any{"success": true})
}

func VerifyOTP(w http.ResponseWriter, r *http.Request) {
	if r.Method != http.MethodPost {
		writeErr(w, 405, "این درخواست مجاز نیست")
		return
	}

	var body otpVerify
	if err := json.NewDecoder(r.Body).Decode(&body); err != nil {
		writeErr(w, 400, "درخواست نامعتبر است")
		return
	}

	role := body.Role
	if role == "" {
		role = "customer"
	}
	if role != "customer" && role != "courier" {
		writeErr(w, 400, "نقش نامعتبر است")
		return
	}

	devOK := false
	if devCode := os.Getenv("OTP_DEV_CODE"); devCode != "" && devCode == body.Code {
		devOK = true
	}

	if !devOK {
		if _, err := otp.DefaultStore.Verify(body.Phone, body.Code, body.Purpose); err != nil {
			writeErr(w, 400, err.Error())
			return
		}
	}

	// Guardian consent OTP only proves the responsible adult is reachable;
	// it must not create a parent account or issue an auth token.
	if body.Purpose == "guardian_consent" {
		writeJSON(w, 200, map[string]any{"success": true, "purpose": "guardian_consent"})
		return
	}

	userID, err := db.GetOrCreateUserByPhone(context.Background(), db.Pool, body.Phone, role)
	if err != nil {
		log.Printf("user creation failed: %v", err)
		writeErr(w, 500, "ساخت حساب ناموفق بود. دوباره تلاش کنید")
		return
	}
	if u, uerr := db.GetUserByID(context.Background(), db.Pool, userID); uerr == nil && u != nil && !u.IsActive {
		writeErr(w, 403, "حساب کاربری غیرفعال است")
		return
	}

	if role == "courier" {
		_ = db.EnsureCourierRole(context.Background(), db.Pool, userID)
	}
	if strings.TrimSpace(body.ReferralCode) != "" {
		if aerr := tryApplyReferral(context.Background(), userID, role, body.ReferralCode); aerr != nil {
			log.Printf("referral apply skipped: %v", aerr)
		}
	}

	issuedRole := role
	if user, userErr := db.GetUserByID(context.Background(), db.Pool, userID); userErr == nil && user.Role == "admin" {
		issuedRole = "admin"
	}
	issueToken(w, userID, body.Phone, issuedRole)
}

func issueToken(w http.ResponseWriter, userID, phone, role string) {
	secret := os.Getenv("JWT_SECRET")
	if secret == "" {
		secret = "dev-secret-do-not-use-in-production"
	}

	now := time.Now()
	token := jwt.NewWithClaims(jwt.SigningMethodHS256, jwt.MapClaims{
		"sub":   userID,
		"phone": phone,
		"role":  role,
		"iat":   now.Unix(),
		"exp":   now.Add(365 * 24 * time.Hour).Unix(),
	})
	tokenString, err := token.SignedString([]byte(secret))
	if err != nil {
		writeErr(w, 500, "ورود انجام نشد. دوباره تلاش کنید")
		return
	}

	payload := map[string]any{
		"token": tokenString,
		"user":  map[string]any{"phone": phone, "id": userID, "role": role},
	}

	if role == "courier" {
		profile, err := db.GetCourierProfile(context.Background(), db.Pool, userID)
		if err == nil {
			payload["courier"] = map[string]any{
				"kycStatus":       profile.KycStatus,
				"tier":            profile.Tier,
				"rejectionReason": profile.RejectionReason,
				"hasDocuments":    db.CourierDocsComplete(profile),
			}
		} else if errors.Is(err, pgx.ErrNoRows) {
			payload["courier"] = nil
		}
	}

	writeJSON(w, 200, payload)
}

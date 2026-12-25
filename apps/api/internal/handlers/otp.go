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

func maskPhone(phone string) string {
	if len(phone) <= 6 {
		return strings.Repeat("*", len(phone))
	}
	return phone[:4] + strings.Repeat("*", len(phone)-6) + phone[len(phone)-2:]
}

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

// stagingEnv reports whether a testing shortcut may be used. Both the shortcut
// and BARROW_ENV=staging have to be set, so production cannot enable it by one typo.
func stagingEnv() bool { return os.Getenv("BARROW_ENV") == "staging" }

// devOTPCode is the fixed code accepted on staging, or "".
func devOTPCode() string {
	if !stagingEnv() {
		return ""
	}
	return os.Getenv("OTP_DEV_CODE")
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

	key := otp.Key{Phone: body.Phone, Purpose: body.Purpose}
	switch body.Purpose {
	case "registration", "login":
	case "guardian_consent":
		c, ok := guardianRequester(w, r, body.Phone)
		if !ok {
			return
		}
		key.UserID = c.Sub
	default:
		writeErr(w, 400, "نوع درخواست نامعتبر است")
		return
	}

	limit := !(stagingEnv() && os.Getenv("OTP_DISABLE_RATE") == "1")
	if limit && !allowIP(otpRequestIPLimit, r) {
		writeErr(w, 429, tooManyFA)
		return
	}
	// On staging a fixed code short-circuits live SMS.
	live := devOTPCode() == ""
	if live && smsSendLimit().full(smsBudgetKey) {
		refuseSMS(w)
		return
	}
	code, err := otp.GenerateOTP()
	if err != nil {
		writeErr(w, 500, "ساخت کد ناموفق بود")
		return
	}
	id, err := otp.DefaultStore.Issue(r.Context(), key, code, limit)
	if errors.Is(err, otp.ErrRateLimited) {
		writeErr(w, 429, err.Error())
		return
	}
	if err != nil {
		log.Printf("otp issue: %v", err)
		writeErr(w, 500, "ساخت کد ناموفق بود")
		return
	}

	if live {
		// Counted only after the per-phone limit, so one number cannot use up
		// everyone's budget.
		if !smsSendLimit().Allow(smsBudgetKey) {
			if rerr := otp.DefaultStore.Remove(context.WithoutCancel(r.Context()), id); rerr != nil {
				log.Printf("otp remove: %v", rerr)
			}
			refuseSMS(w)
			return
		}
		if err := sendOTP(r.Context(), body.Phone, code); err != nil {
			if rerr := otp.DefaultStore.Remove(context.WithoutCancel(r.Context()), id); rerr != nil {
				log.Printf("otp remove: %v", rerr)
			}
			log.Printf("otp send failed for %s: %v", maskPhone(body.Phone), err)
			writeErr(w, http.StatusBadGateway, smsir.UserMessage(err))
			return
		}
	}

	writeJSON(w, 200, map[string]any{"success": true})
}

var sendOTP = func(ctx context.Context, phone, code string) error {
	if smsir.Configured() {
		return smsir.SendOTP(ctx, phone, code)
	}
	return kavenegar.SendOTP(ctx, phone, code)
}

// guardianRequester checks that a logged-in courier is asking about someone else.
func guardianRequester(w http.ResponseWriter, r *http.Request, guardianPhone string) (*Claims, bool) {
	c, ok := requireAuth(w, r)
	if !ok {
		return nil, false
	}
	if c.Role != "courier" {
		writeErr(w, 403, "courier role required")
		return nil, false
	}
	own := c.Phone
	if pool := dbPool(); pool != nil {
		u, err := db.GetUserByID(r.Context(), pool, c.Sub)
		if err != nil {
			writeErr(w, 500, "خواندن حساب ناموفق بود")
			return nil, false
		}
		own = u.Phone
	}
	if guardianPhone == own {
		writeErr(w, 400, "شماره سرپرست باید با شماره خودتان فرق داشته باشد")
		return nil, false
	}
	return c, true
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
	if !phoneRE.MatchString(body.Phone) {
		writeErr(w, 400, "شماره موبایل معتبر نیست")
		return
	}
	key := otp.Key{Phone: body.Phone, Purpose: body.Purpose}
	switch body.Purpose {
	case "registration", "login":
	case "guardian_consent":
		c, ok := guardianRequester(w, r, body.Phone)
		if !ok {
			return
		}
		key.UserID = c.Sub
	default:
		writeErr(w, 400, "نوع درخواست نامعتبر است")
		return
	}
	if !allowIP(otpVerifyIPLimit, r) {
		writeErr(w, 429, tooManyFA)
		return
	}

	// The staging code still has to pass through the store so that consent is recorded.
	devCode := devOTPCode()
	devOK := devCode != "" && devCode == body.Code
	if devOK && body.Purpose == "guardian_consent" {
		if _, err := otp.DefaultStore.Issue(r.Context(), key, body.Code, false); err != nil {
			writeErr(w, 500, "بررسی کد ناموفق بود")
			return
		}
		devOK = false
	}
	if !devOK {
		if err := otp.DefaultStore.Verify(r.Context(), key, body.Code); err != nil {
			if otp.IsUserError(err) {
				writeErr(w, 400, err.Error())
				return
			}
			log.Printf("otp verify: %v", err)
			writeErr(w, 500, "بررسی کد ناموفق بود")
			return
		}
	}

	// Guardian consent OTP only proves the responsible adult is reachable;
	// it must not create a parent account or issue an auth token.
	if body.Purpose == "guardian_consent" {
		writeJSON(w, 200, map[string]any{"success": true, "purpose": "guardian_consent"})
		return
	}

	userID, err := db.GetOrCreateUserByPhone(r.Context(), db.Pool, body.Phone, role)
	if err != nil {
		log.Printf("user creation failed: %v", err)
		writeErr(w, 500, "ساخت حساب ناموفق بود. دوباره تلاش کنید")
		return
	}
	u, err := db.GetUserByID(r.Context(), db.Pool, userID)
	if err != nil {
		log.Printf("load user: %v", err)
		writeErr(w, 500, "ورود انجام نشد. دوباره تلاش کنید")
		return
	}
	if !u.IsActive {
		writeErr(w, 403, "حساب کاربری غیرفعال است")
		return
	}

	if strings.TrimSpace(body.ReferralCode) != "" {
		if aerr := tryApplyReferral(r.Context(), userID, role, body.ReferralCode); aerr != nil {
			log.Printf("referral apply skipped: %v", aerr)
		}
	}

	issuedRole := role
	if u.Role == "admin" {
		issuedRole = "admin"
	}
	issueToken(w, userID, body.Phone, issuedRole)
}

func issueToken(w http.ResponseWriter, userID, phone, role string) {
	secret, err := jwtSecret()
	if err != nil {
		log.Printf("auth: cannot issue token: %v", err)
		writeErr(w, 500, "ورود انجام نشد. دوباره تلاش کنید")
		return
	}

	now := time.Now()
	token := jwt.NewWithClaims(jwt.SigningMethodHS256, jwt.MapClaims{
		"sub":   userID,
		"phone": phone,
		"role":  role,
		"iat":   now.Unix(),
		"exp":   now.Add(365 * 24 * time.Hour).Unix(),
	})
	tokenString, err := token.SignedString(secret)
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
				"submitted":       db.Submitted(profile),
			}
		} else if errors.Is(err, pgx.ErrNoRows) {
			payload["courier"] = nil
		}
	}

	writeJSON(w, 200, payload)
}

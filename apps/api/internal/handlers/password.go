package handlers

import (
	"context"
	"encoding/json"
	"errors"
	"log"
	"net/http"
	"strings"
	"unicode/utf8"

	"github.com/barrow/api/internal/db"
	"golang.org/x/crypto/bcrypt"
)

const minPasswordLen = 8

var errPasswordShort = errors.New("رمز عبور باید حداقل ۸ کاراکتر باشد")

func hashPassword(pw string) (string, error) {
	if utf8.RuneCountInString(pw) < minPasswordLen {
		return "", errPasswordShort
	}
	b, err := bcrypt.GenerateFromPassword([]byte(pw), bcrypt.DefaultCost)
	if err != nil {
		return "", err
	}
	return string(b), nil
}

func passwordMatches(hash, pw string) bool {
	if hash == "" || pw == "" {
		return false
	}
	return bcrypt.CompareHashAndPassword([]byte(hash), []byte(pw)) == nil
}

func issuedRoleForPasswordLogin(requested, userRole string) (string, string) {
	if requested == "" {
		requested = "customer"
	}
	if requested != "customer" && requested != "courier" {
		return "", "نقش نامعتبر است"
	}
	if userRole == "admin" {
		return "admin", ""
	}
	if requested == "courier" && userRole != "courier" {
		return "", "این حساب سفیر نیست"
	}
	return requested, ""
}

func PasswordLogin(w http.ResponseWriter, r *http.Request) {
	if r.Method != http.MethodPost {
		writeErr(w, 405, "این درخواست مجاز نیست")
		return
	}
	var body struct {
		Phone        string `json:"phone"`
		Password     string `json:"password"`
		Role         string `json:"role"`
		ReferralCode string `json:"referralCode"`
	}
	if err := json.NewDecoder(r.Body).Decode(&body); err != nil {
		writeErr(w, 400, "درخواست نامعتبر است")
		return
	}
	if !phoneRE.MatchString(body.Phone) {
		writeErr(w, 400, "شماره موبایل معتبر نیست")
		return
	}
	if body.Password == "" {
		writeErr(w, 400, "رمز عبور را وارد کنید")
		return
	}

	const generic = "شماره یا رمز نادرست است"
	u, err := db.GetUserAuthByPhone(context.Background(), dbPool(), body.Phone)
	if err != nil {
		writeErr(w, 401, generic)
		return
	}
	if !u.IsActive {
		writeErr(w, 403, "حساب کاربری غیرفعال است")
		return
	}
	if u.PasswordHash == "" {
		writeErr(w, 401, "برای این شماره رمزی تنظیم نشده؛ با پیامک وارد شوید")
		return
	}
	if !passwordMatches(u.PasswordHash, body.Password) {
		writeErr(w, 401, generic)
		return
	}

	issued, errMsg := issuedRoleForPasswordLogin(body.Role, u.Role)
	if errMsg != "" {
		writeErr(w, 403, errMsg)
		return
	}
	if strings.TrimSpace(body.ReferralCode) != "" {
		if aerr := tryApplyReferral(r.Context(), u.ID, issued, body.ReferralCode); aerr != nil {
			log.Printf("referral apply skipped: %v", aerr)
		}
	}
	issueToken(w, u.ID, u.Phone, issued)
}

func SetPassword(w http.ResponseWriter, r *http.Request) {
	if r.Method != http.MethodPut && r.Method != http.MethodPost {
		writeErr(w, 405, "این درخواست مجاز نیست")
		return
	}
	c, ok := requireAuth(w, r)
	if !ok {
		return
	}
	var body struct {
		Password        string `json:"password"`
		CurrentPassword string `json:"currentPassword"`
	}
	if err := json.NewDecoder(r.Body).Decode(&body); err != nil {
		writeErr(w, 400, "درخواست نامعتبر است")
		return
	}
	hash, err := hashPassword(body.Password)
	if err != nil {
		writeErr(w, 400, err.Error())
		return
	}
	existing, err := db.GetUserAuthByID(context.Background(), dbPool(), c.Sub)
	if err != nil {
		writeErr(w, 404, "user not found")
		return
	}
	if existing.PasswordHash != "" {
		if !passwordMatches(existing.PasswordHash, body.CurrentPassword) {
			writeErr(w, 401, "رمز فعلی نادرست است")
			return
		}
	}
	if err := db.SetUserPasswordHash(context.Background(), dbPool(), c.Sub, hash); err != nil {
		writeErr(w, 500, "update failed")
		return
	}
	writeJSON(w, 200, map[string]any{"ok": true, "hasPassword": true})
}

package handlers

import (
	"encoding/json"
	"errors"
	"log"
	"net/http"
	"strings"
	"sync"
	"unicode/utf8"

	"github.com/barrow/api/internal/db"
	"github.com/jackc/pgx/v5"
	"golang.org/x/crypto/bcrypt"
)

const minPasswordLen = 8

var errPasswordShort = errors.New("رمز عبور باید حداقل ۸ کاراکتر باشد")

func hashPassword(pw string) (string, error) {
	if utf8.RuneCountInString(pw) < minPasswordLen {
		return "", errPasswordShort
	}
	// bcrypt reads only 72 bytes.
	if len(pw) > 72 {
		return "", errors.New("رمز عبور خیلی طولانی است")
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

// dummyPasswordHash costs as much to compare as a real one.
var dummyPasswordHash = sync.OnceValue(func() string {
	b, err := bcrypt.GenerateFromPassword([]byte("no account has this password"), bcrypt.DefaultCost)
	if err != nil {
		panic(err)
	}
	return string(b)
})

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

	if !passwordPhoneLimit.Allow(body.Phone) || !allowIP(passwordIPLimit, r) {
		writeErr(w, 429, tooManyFA)
		return
	}

	// An unknown number, an account without a password and a wrong password get
	// the same answer after the same work, so none reveals who is registered.
	u, err := db.GetUserAuthByPhone(r.Context(), dbPool(), body.Phone)
	if err != nil && !errors.Is(err, pgx.ErrNoRows) {
		log.Printf("password login: %v", err)
		writeErr(w, 500, "ورود انجام نشد. دوباره تلاش کنید")
		return
	}
	hash := ""
	if err == nil {
		hash = u.PasswordHash
	}
	known := hash != ""
	if !known {
		hash = dummyPasswordHash()
	}
	if !passwordMatches(hash, body.Password) || !known {
		writeErr(w, 401, "شماره یا رمز نادرست است. می‌توانید با کد پیامکی وارد شوید")
		return
	}
	if !u.IsActive {
		writeErr(w, 403, "حساب کاربری غیرفعال است")
		return
	}

	passwordPhoneLimit.Reset(body.Phone)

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
	existing, err := db.GetUserAuthByID(r.Context(), dbPool(), c.Sub)
	if err != nil {
		writeErr(w, 404, "user not found")
		return
	}
	if existing.PasswordHash != "" {
		if !passwordPhoneLimit.Allow("change:" + c.Sub) {
			writeErr(w, 429, tooManyFA)
			return
		}
		if !passwordMatches(existing.PasswordHash, body.CurrentPassword) {
			writeErr(w, 401, "رمز فعلی نادرست است")
			return
		}
	}
	if err := db.SetUserPasswordHash(r.Context(), dbPool(), c.Sub, hash); err != nil {
		writeErr(w, 500, "update failed")
		return
	}
	writeJSON(w, 200, map[string]any{"ok": true, "hasPassword": true})
}

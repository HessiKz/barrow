package handlers

import (
	"context"
	"encoding/base64"
	"encoding/json"
	"errors"
	"fmt"
	"io"
	"log"
	"net/http"
	"os"
	"path/filepath"
	"strings"
	"time"

	"github.com/barrow/api/internal/db"
	"github.com/barrow/api/internal/services/storage"
	"github.com/go-chi/chi/v5"
	"github.com/jackc/pgx/v5"
)

func courierProfileJSON(p any) map[string]any {
	switch v := p.(type) {
	case nil:
		return nil
	default:
		b, _ := json.Marshal(v)
		var m map[string]any
		_ = json.Unmarshal(b, &m)
		return m
	}
}

func GetCourierProfile(w http.ResponseWriter, r *http.Request) {
	c, ok := requireAuth(w, r)
	if !ok {
		return
	}
	if c.Role != "courier" && c.Role != "admin" {
		writeErr(w, 403, "courier role required")
		return
	}
	p, err := db.GetCourierProfile(context.Background(), dbPool(), c.Sub)
	if errors.Is(err, pgx.ErrNoRows) {
		writeJSON(w, 404, map[string]any{"error": "profile not found", "courier": nil})
		return
	}
	if err != nil {
		writeErr(w, 500, "profile error")
		return
	}
	u, _ := db.GetUserByID(context.Background(), dbPool(), c.Sub)
	out := courierProfileJSON(p)
	if u != nil {
		out["fullName"] = u.FullName
		out["phone"] = u.Phone
	}
	out["registrationComplete"] = p.NationalIDPhotoURL != "" && p.NationalIDPhotoURL != db.DraftPhotoPlaceholder &&
		p.SelfiePhotoURL != "" && p.SelfiePhotoURL != db.DraftPhotoPlaceholder
	writeJSON(w, 200, out)
}

func SaveCourierIdentity(w http.ResponseWriter, r *http.Request) {
	c, ok := requireAuth(w, r)
	if !ok {
		return
	}
	if c.Role != "courier" {
		writeErr(w, 403, "courier role required")
		return
	}

	var body struct {
		FullName            string  `json:"fullName"`
		Tier                string  `json:"tier"`
		NationalIDNumber    *string `json:"nationalIdNumber"`
		ForeignNationalCode *string `json:"foreignNationalCode"`
	}
	if err := json.NewDecoder(r.Body).Decode(&body); err != nil {
		writeErr(w, 400, "invalid request")
		return
	}

	name := strings.TrimSpace(body.FullName)
	if len([]rune(name)) < 3 {
		writeErr(w, 400, "نام و نام خانوادگی را کامل وارد کنید")
		return
	}
	switch body.Tier {
	case "four_wheel", "hand_cart", "two_wheel", "on_foot":
	default:
		writeErr(w, 400, "نوع فعالیت نامعتبر است")
		return
	}

	var national *string
	var foreign *string
	if body.NationalIDNumber != nil {
		n := strings.TrimSpace(*body.NationalIDNumber)
		n = digitsOnly(n)
		if n != "" {
			if len(n) != 10 || !validIranianNationalID(n) {
				writeErr(w, 400, "کد ملی معتبر نیست")
				return
			}
			national = &n
		}
	}
	if body.ForeignNationalCode != nil {
		f := strings.TrimSpace(*body.ForeignNationalCode)
		if f != "" {
			foreign = &f
		}
	}
	if national == nil && foreign == nil {
		writeErr(w, 400, "کد ملی یا کد اتباع الزامی است")
		return
	}

	_ = db.EnsureCourierRole(context.Background(), dbPool(), c.Sub)
	if err := db.UpdateUserFullName(context.Background(), dbPool(), c.Sub, name); err != nil {
		writeErr(w, 500, "update name failed")
		return
	}

	p, err := db.UpsertCourierIdentity(context.Background(), dbPool(), c.Sub, body.Tier, national, foreign)
	if err != nil {
		log.Printf("upsert courier identity: %v", err)
		writeErr(w, 500, "save identity failed")
		return
	}
	writeJSON(w, 200, courierProfileJSON(p))
}

func UploadCourierDocument(w http.ResponseWriter, r *http.Request) {
	c, ok := requireAuth(w, r)
	if !ok {
		return
	}
	if c.Role != "courier" {
		writeErr(w, 403, "courier role required")
		return
	}

	// Ensure a draft profile exists so documents can attach.
	if _, err := db.GetCourierProfile(context.Background(), dbPool(), c.Sub); errors.Is(err, pgx.ErrNoRows) {
		writeErr(w, 400, "ابتدا اطلاعات هویتی را ذخیره کنید")
		return
	} else if err != nil {
		writeErr(w, 500, "profile error")
		return
	}

	const maxMem = 12 << 20
	ctHeader := r.Header.Get("Content-Type")
	if strings.HasPrefix(ctHeader, "application/json") {
		var body struct {
			Kind        string `json:"kind"`
			Filename    string `json:"filename"`
			ContentType string `json:"contentType"`
			DataBase64  string `json:"dataBase64"`
		}
		if jerr := json.NewDecoder(r.Body).Decode(&body); jerr != nil {
			writeErr(w, 400, "invalid upload")
			return
		}
		raw, derr := base64.StdEncoding.DecodeString(body.DataBase64)
		if derr != nil || len(raw) == 0 {
			writeErr(w, 400, "invalid file data")
			return
		}
		url, uerr := storeKYCFile(c.Sub, body.Kind, body.Filename, body.ContentType, raw)
		if uerr != nil {
			writeErr(w, 500, uerr.Error())
			return
		}
		p, perr := applyDocURL(c.Sub, body.Kind, url)
		if perr != nil {
			writeErr(w, 400, perr.Error())
			return
		}
		writeJSON(w, 200, map[string]any{"url": url, "profile": courierProfileJSON(p)})
		return
	}

	if err := r.ParseMultipartForm(maxMem); err != nil {
		writeErr(w, 400, "invalid multipart upload")
		return
	}
	kind := r.FormValue("kind")
	file, hdr, err := r.FormFile("file")
	if err != nil {
		writeErr(w, 400, "file required")
		return
	}
	defer file.Close()
	raw, err := io.ReadAll(io.LimitReader(file, maxMem))
	if err != nil || len(raw) == 0 {
		writeErr(w, 400, "empty file")
		return
	}
	ct := hdr.Header.Get("Content-Type")
	url, uerr := storeKYCFile(c.Sub, kind, hdr.Filename, ct, raw)
	if uerr != nil {
		writeErr(w, 500, uerr.Error())
		return
	}
	p, perr := applyDocURL(c.Sub, kind, url)
	if perr != nil {
		writeErr(w, 400, perr.Error())
		return
	}
	writeJSON(w, 200, map[string]any{"url": url, "profile": courierProfileJSON(p)})
}

func storeKYCFile(userID, kind, filename, contentType string, data []byte) (string, error) {
	switch kind {
	case "national_id", "selfie", "liveness":
	default:
		return "", errors.New("invalid document kind")
	}
	ext := strings.ToLower(filepath.Ext(filename))
	if ext == "" {
		switch {
		case strings.Contains(contentType, "png"):
			ext = ".png"
		case strings.Contains(contentType, "webp"):
			ext = ".webp"
		case strings.Contains(contentType, "mp4"), strings.Contains(contentType, "video"):
			ext = ".mp4"
		default:
			ext = ".jpg"
		}
	}
	path := fmt.Sprintf("%s/%s_%d%s", userID, kind, time.Now().UnixNano(), ext)
	url, err := storage.Upload("kyc-documents", path, data)
	if err != nil {
		return "", fmt.Errorf("upload failed")
	}
	// Local fallback returns a filesystem path; expose a stable API media URL instead.
	if !strings.HasPrefix(url, "http") {
		url = "/api/courier/media/" + path
	}
	return url, nil
}

func applyDocURL(userID, kind, url string) (any, error) {
	var national, selfie, live *string
	switch kind {
	case "national_id":
		national = &url
	case "selfie":
		selfie = &url
	case "liveness":
		live = &url
	default:
		return nil, errors.New("invalid document kind")
	}
	return db.UpdateCourierDocuments(context.Background(), dbPool(), userID, national, selfie, live)
}

func SubmitCourierKYC(w http.ResponseWriter, r *http.Request) {
	c, ok := requireAuth(w, r)
	if !ok {
		return
	}
	if c.Role != "courier" {
		writeErr(w, 403, "courier role required")
		return
	}

	var body struct {
		TermsVersionID string `json:"termsVersionId"`
	}
	_ = json.NewDecoder(r.Body).Decode(&body)

	if body.TermsVersionID != "" {
		if err := db.AcceptTerms(context.Background(), dbPool(), c.Sub, body.TermsVersionID, r.RemoteAddr); err != nil {
			log.Printf("accept courier terms: %v", err)
			writeErr(w, 500, "پذیرش قوانین ثبت نشد")
			return
		}
	}

	p, err := db.SubmitCourierKYC(context.Background(), dbPool(), c.Sub)
	if err != nil {
		writeErr(w, 400, err.Error())
		return
	}
	writeJSON(w, 200, map[string]any{
		"ok":      true,
		"profile": courierProfileJSON(p),
	})
}

func ServeCourierMedia(w http.ResponseWriter, r *http.Request) {
	c, ok := requireAuth(w, r)
	if !ok {
		return
	}
	path := chi.URLParam(r, "*")
	path = filepath.Clean(path)
	if path == "." || strings.HasPrefix(path, "..") || strings.Contains(path, "..") {
		writeErr(w, 400, "invalid path")
		return
	}
	// Couriers may only read their own folder; admins can read any.
	if c.Role != "admin" && !strings.HasPrefix(path, c.Sub+"/") {
		writeErr(w, 403, "forbidden")
		return
	}
	base := os.Getenv("UPLOAD_DIR")
	if base == "" {
		base = filepath.Join("/root/papeyk/apps/api/data", "uploads")
	}
	local := filepath.Join(base, "kyc-documents", path)
	http.ServeFile(w, r, local)
}

func digitsOnly(s string) string {
	var b strings.Builder
	for _, r := range s {
		if r >= '0' && r <= '9' {
			b.WriteRune(r)
		}
	}
	return b.String()
}

func validIranianNationalID(code string) bool {
	if len(code) != 10 {
		return false
	}
	same := true
	for i := 1; i < 10; i++ {
		if code[i] != code[0] {
			same = false
			break
		}
	}
	if same {
		return false
	}
	sum := 0
	for i := 0; i < 9; i++ {
		sum += int(code[i]-'0') * (10 - i)
	}
	r := sum % 11
	check := int(code[9] - '0')
	if r < 2 {
		return check == r
	}
	return check == 11-r
}

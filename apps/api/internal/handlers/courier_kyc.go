package handlers

import (
	"context"
	"encoding/json"
	"errors"
	"fmt"
	"io"
	"log"
	"net/http"
	"path/filepath"
	"strings"
	"time"
	"unicode/utf8"

	"github.com/barrow/api/internal/db"
	"github.com/barrow/api/internal/services/otp"
	"github.com/barrow/api/internal/services/storage"
	"github.com/barrow/api/internal/types"
	"github.com/go-chi/chi/v5"
	"github.com/jackc/pgx/v5"
)

// Minor policy. Floor age blocks registration; the 15–17 band requires guardian consent.
const (
	minorFloorAge = 15
	minorTopAge   = 18
	maxAge        = 90

	// guardianOTPValidity is how long a verified guardian code counts.
	guardianOTPValidity = 30 * time.Minute
)

// parseBirthDate accepts an ISO date that could belong to a living person.
func parseBirthDate(raw string) (time.Time, bool) {
	bd, err := time.Parse("2006-01-02", strings.TrimSpace(raw))
	if err != nil || bd.After(time.Now()) || ageFromBirthDate(bd) > maxAge {
		return time.Time{}, false
	}
	return bd, true
}

func courierProfileJSON(p any) map[string]any {
	switch v := p.(type) {
	case nil:
		return nil
	default:
		b, _ := json.Marshal(v)
		var m map[string]any
		_ = json.Unmarshal(b, &m)
		if profile, ok := v.(*types.CourierProfile); ok && profile != nil {
			m["submitted"] = db.Submitted(profile)
		}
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
	p, err := db.GetCourierProfile(r.Context(), dbPool(), c.Sub)
	if errors.Is(err, pgx.ErrNoRows) {
		writeJSON(w, 404, map[string]any{"error": "profile not found", "courier": nil})
		return
	}
	if err != nil {
		writeErr(w, 500, "profile error")
		return
	}
	u, _ := db.GetUserByID(r.Context(), dbPool(), c.Sub)
	out := courierProfileJSON(p)
	if u != nil {
		out["fullName"] = u.FullName
		out["phone"] = u.Phone
	}
	out["registrationComplete"] = db.CourierDocsComplete(p)
	out["submitted"] = db.Submitted(p)
	// The registration steps resume from this on another device or after a new sign-in.
	if bd, err := db.GetUserBirthDate(r.Context(), dbPool(), c.Sub); err == nil && bd != nil {
		out["birthDate"] = bd.Format("2006-01-02")
	}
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
		BirthDate           string  `json:"birthDate"`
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

	var birth *time.Time
	if body.BirthDate != "" {
		bd, ok := parseBirthDate(body.BirthDate)
		if !ok {
			writeErr(w, 400, "تاریخ تولد معتبر نیست")
			return
		}
		birth = &bd
	}
	if utf8.RuneCountInString(name) > 100 || (foreign != nil && len(*foreign) > 32) {
		writeErr(w, 400, "متن واردشده بیش از حد طولانی است")
		return
	}
	if existing, err := db.GetCourierProfile(r.Context(), dbPool(), c.Sub); err == nil && existing.KycStatus == "approved" {
		writeErr(w, 409, approvedLockedFA)
		return
	} else if err != nil && !errors.Is(err, pgx.ErrNoRows) {
		writeErr(w, 500, "profile error")
		return
	}

	if err := db.UpdateUserFullName(r.Context(), dbPool(), c.Sub, name); err != nil {
		writeErr(w, 500, "update name failed")
		return
	}

	if birth != nil {
		if serr := db.SaveUserBirthDate(r.Context(), dbPool(), c.Sub, *birth); serr != nil {
			log.Printf("save birth date: %v", serr)
			writeErr(w, 500, "save identity failed")
			return
		}
	}

	p, err := db.UpsertCourierIdentity(r.Context(), dbPool(), c.Sub, body.Tier, national, foreign)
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
	existing, err := db.GetCourierProfile(r.Context(), dbPool(), c.Sub)
	if errors.Is(err, pgx.ErrNoRows) {
		writeErr(w, 400, "ابتدا اطلاعات هویتی را ذخیره کنید")
		return
	} else if err != nil {
		writeErr(w, 500, "profile error")
		return
	}

	const maxMem = 24 << 20
	r.Body = http.MaxBytesReader(w, r.Body, maxMem+1<<20)
	ctHeader := r.Header.Get("Content-Type")
	if strings.HasPrefix(ctHeader, "application/json") {
		var body struct {
			Kind        string  `json:"kind"`
			Filename    string  `json:"filename"`
			ContentType string  `json:"contentType"`
			DataBase64  string  `json:"dataBase64"`
			Notes       *string `json:"notes"`
		}
		if jerr := json.NewDecoder(r.Body).Decode(&body); jerr != nil {
			writeErr(w, 400, "درخواست آپلود ناقص است. دوباره تلاش کنید.")
			return
		}
		var url string
		if strings.TrimSpace(body.DataBase64) != "" {
			raw, derr := decodeBase64File(body.DataBase64)
			if derr != nil {
				writeErr(w, 400, derr.Error())
				return
			}
			stored, uerr := storeKYCFile(c.Sub, body.Kind, body.Filename, body.ContentType, raw)
			if uerr != nil {
				writeErr(w, 500, uerr.Error())
				return
			}
			url = stored
		} else if body.Kind != "vehicle" || body.Notes == nil {
			writeErr(w, 400, "دادهٔ فایل نامعتبر است. دوباره بگیرید و ارسال کنید.")
			return
		}
		if existing.KycStatus == "approved" && body.Kind != "vehicle" {
			writeErr(w, 409, approvedLockedFA)
			return
		}
		p, perr := applyDocURL(c.Sub, body.Kind, url, body.Notes)
		if perr != nil {
			writeErr(w, 400, perr.Error())
			return
		}
		writeJSON(w, 200, map[string]any{"url": url, "profile": courierProfileJSON(p)})
		return
	}

	if err := r.ParseMultipartForm(maxMem); err != nil {
		writeErr(w, 400, "ارسال فایل ناموفق بود. حجم را کمتر کنید و دوباره بفرستید.")
		return
	}
	kind := r.FormValue("kind")
	if existing.KycStatus == "approved" && kind != "vehicle" {
		writeErr(w, 409, approvedLockedFA)
		return
	}
	file, hdr, err := r.FormFile("file")
	if err != nil {
		writeErr(w, 400, "فایل برای ارسال پیدا نشد. دوباره بگیرید.")
		return
	}
	defer file.Close()
	raw, err := io.ReadAll(io.LimitReader(file, maxMem))
	if err != nil || len(raw) == 0 {
		writeErr(w, 400, "فایل خالی است. دوباره بگیرید.")
		return
	}
	ct := hdr.Header.Get("Content-Type")
	url, uerr := storeKYCFile(c.Sub, kind, hdr.Filename, ct, raw)
	if uerr != nil {
		writeErr(w, 500, uerr.Error())
		return
	}
	notes := r.FormValue("notes")
	var notesPtr *string
	if strings.TrimSpace(notes) != "" {
		notesPtr = &notes
	}
	p, perr := applyDocURL(c.Sub, kind, url, notesPtr)
	if perr != nil {
		writeErr(w, 400, perr.Error())
		return
	}
	writeJSON(w, 200, map[string]any{"url": url, "profile": courierProfileJSON(p)})
}

func storeKYCFile(userID, kind, filename, contentType string, data []byte) (string, error) {
	switch kind {
	case "national_id", "national_id_back", "birth_cert", "selfie", "liveness", "guardian_letter", "vehicle":
	default:
		return "", errors.New("نوع مدرک نامعتبر است.")
	}
	ext := strings.ToLower(filepath.Ext(filename))
	switch ext {
	case ".jpg", ".jpeg", ".png", ".webp", ".webm", ".mp4", ".m4v", ".pdf":
	default:
		switch {
		case strings.Contains(contentType, "png"):
			ext = ".png"
		case strings.Contains(contentType, "webp"):
			ext = ".webp"
		case strings.Contains(contentType, "webm"):
			ext = ".webm"
		case strings.Contains(contentType, "mp4"), strings.Contains(contentType, "video"):
			ext = ".mp4"
		case strings.Contains(contentType, "pdf"):
			ext = ".pdf"
		default:
			ext = ".jpg"
		}
	}
	path := fmt.Sprintf("%s/%s_%d%s", userID, kind, time.Now().UnixNano(), ext)
	_, err := storage.Upload("kyc-documents", path, data)
	if err != nil {
		log.Printf("kyc store %s/%s: %v", userID, kind, err)
		return "", errors.New("ارسال به سرور ناموفق بود. اتصال اینترنت را بررسی کنید و دوباره بفرستید.")
	}
	// Expose a stable API media URL instead of the filesystem path.
	return "/api/courier/media/" + path, nil
}

func applyDocURL(userID, kind, url string, notes *string) (any, error) {
	patch := db.CourierDocPatch{}
	switch kind {
	case "national_id":
		if url == "" {
			return nil, errors.New("نوع مدرک نامعتبر است.")
		}
		patch.NationalIDPhoto = &url
	case "national_id_back":
		if url == "" {
			return nil, errors.New("نوع مدرک نامعتبر است.")
		}
		patch.NationalIDBack = &url
	case "birth_cert":
		if url == "" {
			return nil, errors.New("نوع مدرک نامعتبر است.")
		}
		patch.BirthCert = &url
	case "selfie":
		if url == "" {
			return nil, errors.New("نوع مدرک نامعتبر است.")
		}
		patch.Selfie = &url
		if serr := db.SetUserAvatar(context.Background(), dbPool(), userID, url); serr != nil {
			log.Printf("avatar from selfie: %v", serr)
		}
	case "liveness":
		if url == "" {
			return nil, errors.New("نوع مدرک نامعتبر است.")
		}
		patch.Liveness = &url
	case "vehicle":
		if url != "" {
			patch.Vehicle = &url
		}
		if notes != nil {
			trimmed := strings.TrimSpace(*notes)
			patch.VehicleNotes = &trimmed
		}
		if patch.Vehicle == nil && patch.VehicleNotes == nil {
			return nil, errors.New("عکس وسیله یا مشخصات آن لازم است")
		}
	default:
		return nil, errors.New("نوع مدرک نامعتبر است.")
	}
	return db.PatchCourierDocuments(context.Background(), dbPool(), userID, patch)
}

// UploadGuardianLetter stores the optional signed consent letter for a minor's
// guardian. It is not attached to the courier profile; the URL is persisted at
// KYC submit time into guardian_consents.letter_url.
func UploadGuardianLetter(w http.ResponseWriter, r *http.Request) {
	c, ok := requireAuth(w, r)
	if !ok {
		return
	}
	if c.Role != "courier" {
		writeErr(w, 403, "courier role required")
		return
	}

	const maxMem = 24 << 20
	r.Body = http.MaxBytesReader(w, r.Body, maxMem+1<<20)
	ctHeader := r.Header.Get("Content-Type")
	if strings.HasPrefix(ctHeader, "application/json") {
		var body struct {
			Filename    string `json:"filename"`
			ContentType string `json:"contentType"`
			DataBase64  string `json:"dataBase64"`
		}
		if jerr := json.NewDecoder(r.Body).Decode(&body); jerr != nil {
			writeErr(w, 400, "درخواست آپلود ناقص است. دوباره تلاش کنید.")
			return
		}
		raw, derr := decodeBase64File(body.DataBase64)
		if derr != nil {
			writeErr(w, 400, derr.Error())
			return
		}
		url, uerr := storeKYCFile(c.Sub, "guardian_letter", body.Filename, body.ContentType, raw)
		if uerr != nil {
			writeErr(w, 500, uerr.Error())
			return
		}
		writeJSON(w, 200, map[string]any{"url": url})
		return
	}

	if err := r.ParseMultipartForm(maxMem); err != nil {
		writeErr(w, 400, "ارسال فایل ناموفق بود. حجم را کمتر کنید و دوباره بفرستید.")
		return
	}
	file, hdr, err := r.FormFile("file")
	if err != nil {
		writeErr(w, 400, "فایل برای ارسال پیدا نشد. دوباره بگیرید.")
		return
	}
	defer file.Close()
	raw, err := io.ReadAll(io.LimitReader(file, maxMem))
	if err != nil || len(raw) == 0 {
		writeErr(w, 400, "فایل خالی است. دوباره بگیرید.")
		return
	}
	ct := hdr.Header.Get("Content-Type")
	url, uerr := storeKYCFile(c.Sub, "guardian_letter", hdr.Filename, ct, raw)
	if uerr != nil {
		writeErr(w, 500, uerr.Error())
		return
	}
	writeJSON(w, 200, map[string]any{"url": url})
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
		BirthDate      string `json:"birthDate"`
		Guardian       *struct {
			GuardianFullName   string  `json:"guardianFullName"`
			GuardianNationalID *string `json:"guardianNationalId"`
			GuardianMobile     string  `json:"guardianMobile"`
			LetterURL          *string `json:"letterUrl"`
		} `json:"guardian"`
	}
	if err := json.NewDecoder(r.Body).Decode(&body); err != nil {
		writeErr(w, 400, "invalid request")
		return
	}
	ctx := r.Context()

	p, err := db.GetCourierProfile(ctx, dbPool(), c.Sub)
	if err != nil {
		writeErr(w, 400, "profile not found")
		return
	}
	if p.KycStatus == "approved" {
		writeErr(w, 409, approvedLockedFA)
		return
	}
	if p.KycStatus == "rejected" {
		used, err := db.KYCRejections(ctx, dbPool(), c.Sub)
		if err != nil {
			writeErr(w, 500, "profile error")
			return
		}
		if used > settingNumber(ctx, "max_kyc_retries", 3) {
			writeJSON(w, 409, map[string]string{
				"error": "دفعات مجاز ارسال دوباره تمام شده. با پشتیبانی تماس بگیرید",
				"code":  "kyc_retry_limit",
			})
			return
		}
	}

	// Birth date: the one sent now, else the one saved with the identity step.
	var bd time.Time
	if body.BirthDate != "" {
		parsed, ok := parseBirthDate(body.BirthDate)
		if !ok {
			writeErr(w, 400, "تاریخ تولد معتبر نیست")
			return
		}
		bd = parsed
	} else {
		saved, err := db.GetUserBirthDate(ctx, dbPool(), c.Sub)
		if err != nil {
			writeErr(w, 500, "profile error")
			return
		}
		if saved == nil {
			writeJSON(w, 400, map[string]string{"error": "تاریخ تولد را وارد کنید", "code": "birth_date_required"})
			return
		}
		bd = *saved
	}
	age := ageFromBirthDate(bd)
	if age < minorFloorAge {
		writeErr(w, 400, "ثبت‌نام برای افراد زیر ۱۵ سال امکان‌پذیر نیست")
		return
	}
	if age > maxAge {
		writeErr(w, 400, "تاریخ تولد معتبر نیست")
		return
	}

	if !db.CourierDocsComplete(p) {
		writeErr(w, 400, "مدارک هویتی، تصویر کاربری، ویدئوی احراز و در صورت نیاز عکس وسیله نقلیه الزامی است")
		return
	}

	if age < minorTopAge {
		g := body.Guardian
		if g == nil || utf8.RuneCountInString(strings.TrimSpace(g.GuardianFullName)) < 3 {
			writeErr(w, 400, "تایید ولی یا سرپرست برای افراد زیر ۱۸ سال الزامی است")
			return
		}
		if g.LetterURL != nil && *g.LetterURL == "" {
			g.LetterURL = nil
		}
		// The reviewer opens this link, so it must be the courier's own upload.
		if g.LetterURL != nil && (!strings.HasPrefix(*g.LetterURL, "/api/courier/media/"+c.Sub+"/guardian_letter_") || strings.Contains(*g.LetterURL, "..")) {
			writeErr(w, 400, "فایل رضایت‌نامه نامعتبر است. دوباره بارگذاری کنید")
			return
		}
		mobile := normalizeIRMobile(g.GuardianMobile)
		u, err := db.GetUserByID(ctx, dbPool(), c.Sub)
		if err != nil {
			writeErr(w, 500, "profile error")
			return
		}
		if mobile == "" || mobile == u.Phone {
			writeErr(w, 400, "شماره سرپرست باید معتبر باشد و با شماره خودتان فرق داشته باشد")
			return
		}
		verified, err := otp.DefaultStore.VerifiedSince(ctx, c.Sub, mobile, "guardian_consent", time.Now().Add(-guardianOTPValidity))
		if err != nil {
			log.Printf("guardian otp lookup: %v", err)
			writeErr(w, 500, "ثبت رضایت سرپرست ناموفق بود")
			return
		}
		if !verified {
			writeJSON(w, 400, map[string]string{
				"error": "کد تأیید سرپرست را دوباره بگیرید",
				"code":  "guardian_otp_required",
			})
			return
		}
		if _, gerr := db.UpsertGuardianConsent(ctx, dbPool(), c.Sub,
			strings.TrimSpace(g.GuardianFullName), g.GuardianNationalID, mobile, true, g.LetterURL); gerr != nil {
			log.Printf("upsert guardian consent: %v", gerr)
			writeErr(w, 500, "ثبت رضایت سرپرست ناموفق بود")
			return
		}
	}

	if err := db.SaveUserBirthDate(ctx, dbPool(), c.Sub, bd); err != nil {
		writeErr(w, 500, "profile error")
		return
	}
	if body.TermsVersionID != "" {
		if err := db.AcceptTerms(ctx, dbPool(), c.Sub, body.TermsVersionID, requestIP(r)); err != nil {
			log.Printf("accept courier terms: %v", err)
			writeErr(w, 500, "پذیرش قوانین ثبت نشد")
			return
		}
	}

	p, err = db.SubmitCourierKYC(ctx, dbPool(), c.Sub)
	if err != nil {
		writeErr(w, 400, err.Error())
		return
	}
	// The garage shows what was registered. The registration is stored either way.
	if err := db.EnsureRegisteredVehicle(ctx, dbPool(), c.Sub); err != nil {
		log.Printf("register vehicle %s: %v", c.Sub, err)
	}
	writeJSON(w, 200, map[string]any{
		"ok":      true,
		"profile": courierProfileJSON(p),
	})
}

const approvedLockedFA = "پرونده شما تایید شده است. برای تغییر مدارک تیکت پشتیبانی ثبت کنید"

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
	base, err := storage.BaseDir()
	if err != nil {
		log.Print(err)
		writeErr(w, 500, "ذخیره‌سازی پیکربندی نشده")
		return
	}
	local := filepath.Join(base, "kyc-documents", path)
	writeMediaFile(w, r, local)
}

func MediaContentType(name string) string {
	switch strings.ToLower(filepath.Ext(name)) {
	case ".webm":
		return "video/webm"
	case ".mp4", ".m4v":
		return "video/mp4"
	case ".png":
		return "image/png"
	case ".webp":
		return "image/webp"
	case ".jpg", ".jpeg":
		return "image/jpeg"
	case ".pdf":
		return "application/pdf"
	default:
		return "application/octet-stream"
	}
}

func writeMediaFile(w http.ResponseWriter, r *http.Request, local string) {
	w.Header().Set("Content-Type", MediaContentType(local))
	w.Header().Set("Accept-Ranges", "bytes")
	w.Header().Set("X-Content-Type-Options", "nosniff")
	// ID documents and parcel photos must not stay in any cache.
	w.Header().Set("Cache-Control", "private, no-store")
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

// tehran has had no daylight saving since 2022.
var tehran = time.FixedZone("Asia/Tehran", 3*3600+30*60)

// ageFromBirthDate is the age in completed years, by the date in Iran.
func ageFromBirthDate(bd time.Time) int { return ageOn(bd, time.Now()) }

func ageOn(bd, at time.Time) int {
	now := at.In(tehran)
	age := now.Year() - bd.Year()
	if now.Month() < bd.Month() || (now.Month() == bd.Month() && now.Day() < bd.Day()) {
		age--
	}
	return age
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

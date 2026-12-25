package handlers

import (
	"context"
	"encoding/json"
	"errors"
	"io"
	"log"
	"math"
	"net/http"
	"strings"

	"github.com/barrow/api/internal/db"
	"github.com/go-chi/chi/v5"
	"github.com/jackc/pgx/v5"
)

const maxVehiclePhotos = 6

type vehicleBody struct {
	Tier       string   `json:"tier"`
	Title      string   `json:"title"`
	Color      string   `json:"color"`
	CapacityKg *float64 `json:"capacityKg"`
	Notes      string   `json:"notes"`
}

func validTier(t string) bool {
	switch t {
	case "four_wheel", "hand_cart", "two_wheel", "on_foot":
		return true
	}
	return false
}

func (b vehicleBody) input() (db.VehicleInput, error) {
	title := strings.TrimSpace(b.Title)
	color := strings.TrimSpace(b.Color)
	notes := strings.TrimSpace(b.Notes)
	if len([]rune(title)) > 80 || len([]rune(color)) > 40 || len([]rune(notes)) > 500 {
		return db.VehicleInput{}, errors.New("متن واردشده بیش از حد طولانی است")
	}
	if b.CapacityKg != nil && (math.IsNaN(*b.CapacityKg) || *b.CapacityKg < 0 || *b.CapacityKg > 2000) {
		return db.VehicleInput{}, errors.New("ظرفیت بار نامعتبر است")
	}
	return db.VehicleInput{Tier: b.Tier, Title: title, Color: color, CapacityKg: b.CapacityKg, Notes: notes}, nil
}

func writeVehicleErr(w http.ResponseWriter, err error) {
	switch {
	case errors.Is(err, pgx.ErrNoRows):
		writeErr(w, http.StatusNotFound, "وسیله پیدا نشد")
	case errors.Is(err, db.ErrVehicleActive):
		writeErr(w, http.StatusConflict, "وسیلهٔ فعال را نمی‌توان حذف کرد؛ اول وسیلهٔ دیگری را فعال کنید")
	case errors.Is(err, db.ErrVehiclePhotoNeeded):
		writeErr(w, http.StatusConflict, "اول یک عکس از این وسیله اضافه کنید")
	default:
		log.Printf("courier vehicle: %v", err)
		writeErr(w, http.StatusInternalServerError, "ذخیرهٔ وسیله ناموفق بود")
	}
}

func ListCourierVehicles(w http.ResponseWriter, r *http.Request) {
	c, ok := requireCourierActor(w, r)
	if !ok {
		return
	}
	list, err := db.ListVehicles(r.Context(), dbPool(), c.Sub)
	if err != nil {
		writeVehicleErr(w, err)
		return
	}
	// Couriers who registered before the garage was filled see their vehicle here.
	if len(list) == 0 && c.Role == "courier" {
		if err := ensureSubmittedVehicle(r.Context(), c.Sub); err != nil {
			writeVehicleErr(w, err)
			return
		}
		if list, err = db.ListVehicles(r.Context(), dbPool(), c.Sub); err != nil {
			writeVehicleErr(w, err)
			return
		}
	}
	writeJSON(w, http.StatusOK, list)
}

func ensureSubmittedVehicle(ctx context.Context, courierID string) error {
	p, err := db.GetCourierProfile(ctx, dbPool(), courierID)
	if errors.Is(err, pgx.ErrNoRows) {
		return nil
	} else if err != nil {
		return err
	}
	if !db.Submitted(p) {
		return nil
	}
	return db.EnsureRegisteredVehicle(ctx, dbPool(), courierID)
}

func CreateCourierVehicle(w http.ResponseWriter, r *http.Request) {
	c, ok := requireCourierActor(w, r)
	if !ok {
		return
	}
	var body vehicleBody
	if err := json.NewDecoder(r.Body).Decode(&body); err != nil {
		writeErr(w, http.StatusBadRequest, "invalid request")
		return
	}
	if !validTier(body.Tier) {
		writeErr(w, http.StatusBadRequest, "نوع وسیله نامعتبر است")
		return
	}
	in, err := body.input()
	if err != nil {
		writeErr(w, http.StatusBadRequest, err.Error())
		return
	}
	if _, err := courierProfileFor(r.Context(), c); err != nil {
		writeErr(w, http.StatusBadRequest, "ابتدا ثبت‌نام سفیر را کامل کنید")
		return
	}
	v, err := db.CreateVehicle(r.Context(), dbPool(), c.Sub, in)
	if err != nil {
		writeVehicleErr(w, err)
		return
	}
	writeJSON(w, http.StatusCreated, v)
}

func GetCourierVehicle(w http.ResponseWriter, r *http.Request) {
	c, ok := requireCourierActor(w, r)
	if !ok {
		return
	}
	v, err := db.GetVehicle(r.Context(), dbPool(), c.Sub, chi.URLParam(r, "id"))
	if err != nil {
		writeVehicleErr(w, err)
		return
	}
	writeJSON(w, http.StatusOK, v)
}

func UpdateCourierVehicle(w http.ResponseWriter, r *http.Request) {
	c, ok := requireCourierActor(w, r)
	if !ok {
		return
	}
	var body vehicleBody
	if err := json.NewDecoder(r.Body).Decode(&body); err != nil {
		writeErr(w, http.StatusBadRequest, "invalid request")
		return
	}
	in, err := body.input()
	if err != nil {
		writeErr(w, http.StatusBadRequest, err.Error())
		return
	}
	v, err := db.UpdateVehicle(r.Context(), dbPool(), c.Sub, chi.URLParam(r, "id"), in)
	if err != nil {
		writeVehicleErr(w, err)
		return
	}
	writeJSON(w, http.StatusOK, v)
}

func ActivateCourierVehicle(w http.ResponseWriter, r *http.Request) {
	c, ok := requireCourierActor(w, r)
	if !ok {
		return
	}
	busy, err := db.CourierHasActiveOrder(r.Context(), dbPool(), c.Sub)
	if err != nil {
		writeVehicleErr(w, err)
		return
	}
	if busy {
		writeErr(w, http.StatusConflict, "تا پایان سفارش فعال نمی‌توانی وسیله را عوض کنی")
		return
	}
	v, err := db.ActivateVehicle(r.Context(), dbPool(), c.Sub, chi.URLParam(r, "id"))
	if err != nil {
		writeVehicleErr(w, err)
		return
	}
	writeJSON(w, http.StatusOK, v)
}

func DeleteCourierVehicle(w http.ResponseWriter, r *http.Request) {
	c, ok := requireCourierActor(w, r)
	if !ok {
		return
	}
	if err := db.DeleteVehicle(r.Context(), dbPool(), c.Sub, chi.URLParam(r, "id")); err != nil {
		writeVehicleErr(w, err)
		return
	}
	writeJSON(w, http.StatusOK, map[string]bool{"ok": true})
}

// UploadCourierVehiclePhoto adds a photo, or replaces one when replacePhotoId is sent.
func UploadCourierVehiclePhoto(w http.ResponseWriter, r *http.Request) {
	c, ok := requireCourierActor(w, r)
	if !ok {
		return
	}
	vehicleID := chi.URLParam(r, "id")
	current, err := db.GetVehicle(r.Context(), dbPool(), c.Sub, vehicleID)
	if err != nil {
		writeVehicleErr(w, err)
		return
	}

	const maxMem = 16 << 20
	r.Body = http.MaxBytesReader(w, r.Body, maxMem+1<<20)
	if err := r.ParseMultipartForm(maxMem); err != nil {
		writeErr(w, http.StatusBadRequest, "ارسال عکس ناموفق بود. حجم را کمتر کنید و دوباره بفرستید.")
		return
	}
	replaceID := strings.TrimSpace(r.FormValue("replacePhotoId"))
	if replaceID == "" && len(current.Photos) >= maxVehiclePhotos {
		writeErr(w, http.StatusConflict, "حداکثر ۶ عکس برای هر وسیله")
		return
	}
	file, hdr, err := r.FormFile("file")
	if err != nil {
		writeErr(w, http.StatusBadRequest, "فایل برای ارسال پیدا نشد. دوباره بگیرید.")
		return
	}
	defer file.Close()
	raw, err := io.ReadAll(io.LimitReader(file, maxMem))
	if err != nil || len(raw) == 0 {
		writeErr(w, http.StatusBadRequest, "فایل خالی است. دوباره بگیرید.")
		return
	}
	ct := hdr.Header.Get("Content-Type")
	if !strings.HasPrefix(ct, "image/") {
		writeErr(w, http.StatusBadRequest, "فقط عکس قابل ارسال است")
		return
	}
	url, err := storeKYCFile(c.Sub, "vehicle", hdr.Filename, ct, raw)
	if err != nil {
		writeErr(w, http.StatusInternalServerError, err.Error())
		return
	}
	var v *db.Vehicle
	if replaceID != "" {
		v, err = db.ReplaceVehiclePhoto(r.Context(), dbPool(), c.Sub, vehicleID, replaceID, url)
	} else {
		v, err = db.AddVehiclePhoto(r.Context(), dbPool(), c.Sub, vehicleID, url)
	}
	if err != nil {
		writeVehicleErr(w, err)
		return
	}
	writeJSON(w, http.StatusOK, v)
}

func DeleteCourierVehiclePhoto(w http.ResponseWriter, r *http.Request) {
	c, ok := requireCourierActor(w, r)
	if !ok {
		return
	}
	v, err := db.DeleteVehiclePhoto(r.Context(), dbPool(), c.Sub, chi.URLParam(r, "id"), chi.URLParam(r, "photoId"))
	if err != nil {
		writeVehicleErr(w, err)
		return
	}
	writeJSON(w, http.StatusOK, v)
}

func GetCourierPreferences(w http.ResponseWriter, r *http.Request) {
	c, ok := requireCourierActor(w, r)
	if !ok {
		return
	}
	p, err := db.GetCourierPreferences(r.Context(), dbPool(), c.Sub)
	if err != nil {
		log.Printf("courier prefs: %v", err)
		writeErr(w, http.StatusInternalServerError, "query failed")
		return
	}
	writeJSON(w, http.StatusOK, p)
}

func validRadarPlace(p *db.RadarPlace) bool {
	return p == nil || (p.Lat >= 24 && p.Lat <= 40.5 && p.Lng >= 44 && p.Lng <= 63.5)
}

func SaveCourierPreferences(w http.ResponseWriter, r *http.Request) {
	c, ok := requireCourierActor(w, r)
	if !ok {
		return
	}
	var body db.CourierPreferences
	if err := json.NewDecoder(r.Body).Decode(&body); err != nil {
		writeErr(w, http.StatusBadRequest, "invalid request")
		return
	}
	if body.RadiusM < minRadarRadiusM || body.RadiusM > maxRadarRadiusM {
		writeErr(w, http.StatusBadRequest, "شعاع باید بین ۰٫۵ تا ۳۰ کیلومتر باشد")
		return
	}
	if !validRadarPlace(body.PrefOrigin) || !validRadarPlace(body.PrefDest) {
		writeErr(w, http.StatusBadRequest, "مکان انتخاب‌شده خارج از محدودهٔ سرویس است")
		return
	}
	for _, p := range []*db.RadarPlace{body.PrefOrigin, body.PrefDest} {
		if p != nil {
			p.Label = strings.TrimSpace(p.Label)
			if len([]rune(p.Label)) > 160 {
				p.Label = string([]rune(p.Label)[:160])
			}
		}
	}
	if err := db.SaveCourierPreferences(r.Context(), dbPool(), c.Sub, &body); err != nil {
		log.Printf("save courier prefs: %v", err)
		writeErr(w, http.StatusInternalServerError, "ذخیرهٔ تنظیمات ناموفق بود")
		return
	}
	p, err := db.GetCourierPreferences(r.Context(), dbPool(), c.Sub)
	if err != nil {
		writeErr(w, http.StatusInternalServerError, "query failed")
		return
	}
	writeJSON(w, http.StatusOK, p)
}

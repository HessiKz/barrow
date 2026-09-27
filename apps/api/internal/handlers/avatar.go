package handlers

import (
	"io"
	"net/http"
	"path/filepath"
	"strings"
	"time"

	"github.com/barrow/api/internal/db"
	"github.com/barrow/api/internal/services/storage"
)

func GetOwnAvatar(w http.ResponseWriter, r *http.Request) {
	c, ok := requireAuth(w, r)
	if !ok {
		return
	}
	src := userPhotoURL(r, c.Sub)
	if src == "" || !serveStoredPhoto(w, r, src) {
		writeErr(w, 404, "photo not found")
	}
}

func UploadAvatar(w http.ResponseWriter, r *http.Request) {
	c, ok := requireAuth(w, r)
	if !ok {
		return
	}
	const maxMem = 8 << 20
	r.Body = http.MaxBytesReader(w, r.Body, maxMem+1<<20)
	if err := r.ParseMultipartForm(maxMem); err != nil {
		writeErr(w, 400, "ارسال عکس ناموفق بود. حجم را کمتر کنید.")
		return
	}
	file, hdr, err := r.FormFile("file")
	if err != nil {
		writeErr(w, 400, "فایل پیدا نشد.")
		return
	}
	defer file.Close()
	raw, err := io.ReadAll(io.LimitReader(file, maxMem))
	if err != nil || len(raw) == 0 {
		writeErr(w, 400, "فایل خالی است.")
		return
	}
	ct := hdr.Header.Get("Content-Type")
	ext := strings.ToLower(filepath.Ext(hdr.Filename))
	if ext == "" {
		switch {
		case strings.Contains(ct, "png"):
			ext = ".png"
		case strings.Contains(ct, "webp"):
			ext = ".webp"
		default:
			ext = ".jpg"
		}
	}
	if ext != ".jpg" && ext != ".jpeg" && ext != ".png" && ext != ".webp" {
		writeErr(w, 400, "فقط تصویر مجاز است")
		return
	}
	path := c.Sub + "/avatar_" + time.Now().Format("20060102150405") + ext
	url, uerr := storage.Upload("avatars", path, raw)
	if uerr != nil {
		writeErr(w, 500, "ذخیره عکس ناموفق بود")
		return
	}
	if !strings.HasPrefix(url, "http") {
		url = "/api/users/media/" + path
	}
	if err := db.SetUserAvatar(r.Context(), dbPool(), c.Sub, url); err != nil {
		writeErr(w, 500, "ذخیره عکس ناموفق بود")
		return
	}
	writeJSON(w, 200, map[string]string{"ok": "true", "avatarUrl": "/api/auth/avatar"})
}

func userPhotoURL(r *http.Request, userID string) string {
	if u, err := db.GetUserByID(r.Context(), dbPool(), userID); err == nil && realSelfie(u.AvatarURL) {
		return u.AvatarURL
	}
	if p, err := db.GetCourierProfile(r.Context(), dbPool(), userID); err == nil && realSelfie(p.SelfiePhotoURL) {
		return p.SelfiePhotoURL
	}
	return ""
}

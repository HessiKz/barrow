package handlers

import (
	"encoding/json"
	"errors"
	"log"
	"net/http"
	"strings"

	"github.com/barrow/api/internal/db"
	"github.com/go-chi/chi/v5"
	"github.com/jackc/pgx/v5"
)

func validateKYCDecision(decision string, reason *string) error {
	switch decision {
	case "approved", "needs_in_person_review":
		return nil
	case "rejected":
		if reason == nil || len([]rune(strings.TrimSpace(*reason))) < 3 {
			return errors.New("reason required")
		}
		return nil
	default:
		return errors.New("invalid decision")
	}
}

var kycDecisionCopy = map[string]struct{ title, msg string }{
	"approved":               {"احراز هویت تایید شد", "تبریک! مدارک شما تایید شد و می‌توانید سفر بپذیرید."},
	"rejected":               {"احراز هویت رد شد", "متاسفانه درخواست شما رد شد؛ علت را در پنل سفیر ببینید."},
	"needs_in_person_review": {"بررسی حضوری لازم است", "لطفاً برای تکمیل احراز هویت به دفتر مراجعه کنید."},
}

func ListKYCQueue(w http.ResponseWriter, r *http.Request) {
	c, ok := requireAuth(w, r)
	if !ok {
		return
	}
	if c.Role != "admin" {
		writeErr(w, 403, "admin only")
		return
	}
	items, pending, err := db.ListKYCQueue(r.Context(), dbPool(), r.URL.Query().Get("status"))
	if err != nil {
		log.Printf("list kyc queue: %v", err)
		writeErr(w, 500, "query failed")
		return
	}
	writeJSON(w, 200, map[string]any{"items": items, "pendingCount": pending})
}

func DecideKYC(w http.ResponseWriter, r *http.Request) {
	c, ok := requireAuth(w, r)
	if !ok {
		return
	}
	if c.Role != "admin" {
		writeErr(w, 403, "admin only")
		return
	}
	userID := chi.URLParam(r, "userId")

	var body struct {
		Decision string  `json:"decision"`
		Reason   *string `json:"reason"`
	}
	if err := json.NewDecoder(r.Body).Decode(&body); err != nil {
		writeErr(w, 400, "invalid request")
		return
	}
	if err := validateKYCDecision(body.Decision, body.Reason); err != nil {
		writeErr(w, 400, err.Error())
		return
	}
	if body.Reason != nil {
		trimmed := strings.TrimSpace(*body.Reason)
		body.Reason = &trimmed
	}

	if _, err := db.GetCourierProfile(r.Context(), dbPool(), userID); err != nil {
		if errors.Is(err, pgx.ErrNoRows) {
			writeErr(w, 404, "courier not found")
		} else {
			log.Printf("get courier profile: %v", err)
			writeErr(w, 500, "query failed")
		}
		return
	}

	if err := db.UpdateKYCStatus(r.Context(), dbPool(), userID, body.Decision, body.Reason, c.Sub); err != nil {
		log.Printf("update kyc status: %v", err)
		writeErr(w, 500, "update failed")
		return
	}

	copyMsg := kycDecisionCopy[body.Decision]
	if err := db.CreateNotificationForUser(r.Context(), dbPool(), "operational", copyMsg.title, copyMsg.msg, c.Sub, userID); err != nil {
		log.Printf("kyc notify: %v", err) // non-fatal
	}
	writeJSON(w, 200, map[string]any{"ok": true})
}

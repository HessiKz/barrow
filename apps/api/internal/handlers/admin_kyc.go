package handlers

import (
	"context"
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

// minorApprovalBlock explains why a courier of this age cannot be approved, if so.
// Couriers with no recorded birth date are left to the reviewer.
func minorApprovalBlock(ctx context.Context, userID string) (msg, code string, err error) {
	bd, err := db.GetUserBirthDate(ctx, dbPool(), userID)
	if err != nil || bd == nil {
		return "", "", err
	}
	switch age := ageFromBirthDate(*bd); {
	case age < minorFloorAge:
		return "سن متقاضی کمتر از ۱۵ سال است", "underage", nil
	case age < minorTopAge:
		g, err := db.GetGuardianConsent(ctx, dbPool(), userID)
		if errors.Is(err, pgx.ErrNoRows) || (err == nil && !g.OtpVerified) {
			return "رضایت تأییدشدهٔ سرپرست ثبت نشده است", "guardian_consent_required", nil
		}
		return "", "", err
	}
	return "", "", nil
}

func ListKYCQueue(w http.ResponseWriter, r *http.Request) {
	if _, ok := requireAdmin(w, r); !ok {
		return
	}
	p, page, ok := listParams(w, r, 100)
	if !ok {
		return
	}
	items, total, pending, err := db.ListKYCQueue(r.Context(), dbPool(), p)
	if err != nil {
		writeListError(w, "kyc", err)
		return
	}
	writeJSON(w, 200, map[string]any{"items": items, "pendingCount": pending, "total": total, "page": page, "pageSize": p.Limit})
}

func DecideKYC(w http.ResponseWriter, r *http.Request) {
	c, ok := requireAdmin(w, r)
	if !ok {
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

	profile, err := db.GetCourierProfile(r.Context(), dbPool(), userID)
	if err != nil {
		if errors.Is(err, pgx.ErrNoRows) {
			writeErr(w, 404, "courier not found")
		} else {
			log.Printf("get courier profile: %v", err)
			writeErr(w, 500, "query failed")
		}
		return
	}

	// There is nothing to review until the courier sends the documents.
	if !db.Submitted(profile) {
		writeJSON(w, 409, map[string]string{"error": "این سفیر هنوز ثبت‌نام خود را تکمیل نکرده است", "code": "not_submitted"})
		return
	}

	if body.Decision == "approved" {
		msg, code, err := minorApprovalBlock(r.Context(), userID)
		if err != nil {
			log.Printf("kyc age check: %v", err)
			writeErr(w, 500, "query failed")
			return
		}
		if msg != "" {
			writeJSON(w, 409, map[string]string{"error": msg, "code": code})
			return
		}
	}

	if err := db.UpdateKYCStatus(r.Context(), dbPool(), userID, body.Decision, body.Reason, c.Sub); err != nil {
		log.Printf("update kyc status: %v", err)
		writeErr(w, 500, "update failed")
		return
	}

	copyMsg := kycDecisionCopy[body.Decision]
	notifyUser(r.Context(), userID, c.Sub, notice{Title: copyMsg.title, Body: copyMsg.msg, URL: "/courier", Tag: "kyc"})
	writeJSON(w, 200, map[string]any{"ok": true})
}

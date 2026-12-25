package handlers

import (
	"net/http"
	"regexp"
	"strings"

	"github.com/barrow/api/internal/db"
)

// A landline or mobile with its leading zero, or a short number.
var supportPhoneRE = regexp.MustCompile(`^(0\d{10}|[1-9]\d{3,4})$`)

var phoneCleaner = strings.NewReplacer(" ", "", "-", "", "\u200c", "",
	"۰", "0", "۱", "1", "۲", "2", "۳", "3", "۴", "4", "۵", "5", "۶", "6", "۷", "7", "۸", "8", "۹", "9",
	"٠", "0", "١", "1", "٢", "2", "٣", "3", "٤", "4", "٥", "5", "٦", "6", "٧", "7", "٨", "8", "٩", "9")

func normalizeSupportPhone(s string) string { return phoneCleaner.Replace(s) }

// GetSupportContact is public. Both values are empty until an admin sets them,
// and pages then show neither.
func GetSupportContact(w http.ResponseWriter, r *http.Request) {
	all, err := db.GetSettings(r.Context(), dbPool())
	if err != nil {
		writeErr(w, 500, "query failed")
		return
	}
	writeJSON(w, 200, map[string]string{"phone": all["support_phone"], "hours": all["support_hours"]})
}

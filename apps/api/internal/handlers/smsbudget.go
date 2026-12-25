package handlers

// A total cap on login codes sent, so that SMS cost stays bounded however many
// addresses and numbers a script uses. Held in memory: a restart clears it.

import (
	"log"
	"net/http"
	"os"
	"strconv"
	"sync"
	"time"
)

const (
	defaultSMSPerHour = 500
	smsBudgetKey      = "all"
)

// smsPerHour is OTP_HOURLY_CAP, or the default when unset or not a positive number.
func smsPerHour() int {
	n, err := strconv.Atoi(os.Getenv("OTP_HOURLY_CAP"))
	if err != nil || n <= 0 {
		return defaultSMSPerHour
	}
	return n
}

var smsSendLimit = sync.OnceValue(func() *limiter { return newLimiter(smsPerHour(), time.Hour) })

func refuseSMS(w http.ResponseWriter) {
	log.Printf("SMS HOURLY CAP REACHED: %d login codes in the last hour, refusing to send more (OTP_HOURLY_CAP)", smsSendLimit().max)
	w.Header().Set("Retry-After", "600")
	writeJSON(w, http.StatusServiceUnavailable, map[string]string{
		"error": "ارسال پیامک موقتاً ممکن نیست. کمی بعد دوباره تلاش کنید یا با رمز عبور وارد شوید",
		"code":  "sms_busy",
	})
}

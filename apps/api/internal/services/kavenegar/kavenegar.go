package kavenegar

import (
	"context"
	"errors"
	"fmt"
	"log"
	"net/http"
	"net/url"
	"os"
	"time"
)

var client = &http.Client{Timeout: 15 * time.Second}

var errNotConfigured = errors.New("no SMS provider is configured")

// SendOTP sends a login code. Without credentials it fails, except on staging,
// so a misconfigured server never claims to have sent a message.
func SendOTP(ctx context.Context, phone, code string) error {
	apiKey := os.Getenv("KAVENEGAR_API_KEY")
	pattern := os.Getenv("KAVENEGAR_OTP_PATTERN_CODE")

	if apiKey == "" || pattern == "" {
		if os.Getenv("BARROW_ENV") != "staging" {
			return errNotConfigured
		}
		log.Printf("[kavenegar staging] OTP to %s: code=%s", phone, code)
		return nil
	}

	q := url.Values{"receptor": {phone}, "token": {code}, "template": {pattern}}
	req, err := http.NewRequestWithContext(ctx, http.MethodGet,
		"https://api.kavenegar.com/v1/"+url.PathEscape(apiKey)+"/verify/lookup.json?"+q.Encode(), nil)
	if err != nil {
		return errors.New("kavenegar: bad request")
	}
	resp, err := client.Do(req)
	if err != nil {
		// The URL holds the API key and the code, so it is not wrapped.
		return errors.New("kavenegar send failed")
	}
	defer resp.Body.Close()

	if resp.StatusCode != http.StatusOK {
		return fmt.Errorf("kavenegar status: %d", resp.StatusCode)
	}
	return nil
}

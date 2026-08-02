package kavenegar

import (
	"fmt"
	"log"
	"net/http"
	"os"
)

func SendOTP(phone, code string) error {
	apiKey := os.Getenv("KAVENEGAR_API_KEY")
	pattern := os.Getenv("KAVENEGAR_OTP_PATTERN_CODE")

	if apiKey == "" || pattern == "" {
		log.Printf("[kavenegar dev] OTP to %s: code=%s", phone, code)
		return nil
	}

	url := fmt.Sprintf("https://api.kavenegar.com/v1/%s/verify/lookup.json?receptor=%s&token=%s&template=%s",
		apiKey, phone, code, pattern)

	resp, err := http.Get(url)
	if err != nil {
		return fmt.Errorf("kavenegar send: %w", err)
	}
	defer resp.Body.Close()

	if resp.StatusCode != http.StatusOK {
		return fmt.Errorf("kavenegar status: %d", resp.StatusCode)
	}
	return nil
}

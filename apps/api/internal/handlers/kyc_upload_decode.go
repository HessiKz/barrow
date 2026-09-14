package handlers

import (
	"encoding/base64"
	"errors"
	"strings"
)

func decodeBase64File(s string) ([]byte, error) {
	s = strings.TrimSpace(s)
	s = strings.ReplaceAll(s, "\n", "")
	s = strings.ReplaceAll(s, "\r", "")
	s = strings.ReplaceAll(s, " ", "")
	if i := strings.Index(strings.ToLower(s), ";base64,"); i >= 0 {
		s = s[i+len(";base64,"):]
	}
	raw, err := base64.StdEncoding.DecodeString(s)
	if err != nil {
		raw, err = base64.RawStdEncoding.DecodeString(s)
	}
	if err != nil || len(raw) == 0 {
		return nil, errors.New("دادهٔ فایل نامعتبر است. دوباره بگیرید و ارسال کنید.")
	}
	return raw, nil
}

package handlers

import (
	"encoding/base64"
	"testing"
)

func TestDecodeBase64FileStripsDataURLWithCodecComma(t *testing.T) {
	payload := []byte("webm-bytes-ok")
	encoded := base64.StdEncoding.EncodeToString(payload)
	dataURL := "data:video/webm;codecs=vp8,opus;base64," + encoded
	got, err := decodeBase64File(dataURL)
	if err != nil {
		t.Fatalf("decode: %v", err)
	}
	if string(got) != string(payload) {
		t.Fatalf("got %q want %q", got, payload)
	}
}

func TestDecodeBase64FileRejectsEmpty(t *testing.T) {
	if _, err := decodeBase64File(""); err == nil {
		t.Fatal("empty must fail")
	}
}

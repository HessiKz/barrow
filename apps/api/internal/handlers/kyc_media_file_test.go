package handlers

import (
	"net/http"
	"net/http/httptest"
	"os"
	"path/filepath"
	"testing"
)

func TestMediaContentType(t *testing.T) {
	cases := map[string]string{
		"clip.webm": "video/webm",
		"clip.WEBM": "video/webm",
		"a.mp4":     "video/mp4",
		"a.m4v":     "video/mp4",
		"a.jpg":     "image/jpeg",
		"a.png":     "image/png",
		"a.webp":    "image/webp",
		"a.bin":     "application/octet-stream",
	}
	for name, want := range cases {
		if got := MediaContentType(name); got != want {
			t.Errorf("MediaContentType(%q)=%q want %q", name, got, want)
		}
	}
}

func TestWriteMediaFileRangeAndHead(t *testing.T) {
	dir := t.TempDir()
	path := filepath.Join(dir, "liveness.webm")
	payload := []byte("webm-fixture-bytes-xxxxxxxx")
	if err := os.WriteFile(path, payload, 0o644); err != nil {
		t.Fatal(err)
	}

	headReq := httptest.NewRequest(http.MethodHead, "/media", nil)
	headRec := httptest.NewRecorder()
	writeMediaFile(headRec, headReq, path)
	if headRec.Code != 200 {
		t.Fatalf("HEAD status %d", headRec.Code)
	}
	if ct := headRec.Header().Get("Content-Type"); ct != "video/webm" {
		t.Fatalf("HEAD content-type %q", ct)
	}
	if ar := headRec.Header().Get("Accept-Ranges"); ar != "bytes" {
		t.Fatalf("HEAD accept-ranges %q", ar)
	}
	if headRec.Body.Len() != 0 {
		t.Fatalf("HEAD should have empty body, got %d", headRec.Body.Len())
	}

	rangeReq := httptest.NewRequest(http.MethodGet, "/media", nil)
	rangeReq.Header.Set("Range", "bytes=0-3")
	rangeRec := httptest.NewRecorder()
	writeMediaFile(rangeRec, rangeReq, path)
	if rangeRec.Code != http.StatusPartialContent {
		t.Fatalf("Range status %d", rangeRec.Code)
	}
	if got := rangeRec.Body.Bytes(); string(got) != "webm" {
		t.Fatalf("range body %q", got)
	}
	if ct := rangeRec.Header().Get("Content-Type"); ct != "video/webm" {
		t.Fatalf("Range content-type %q", ct)
	}
}

package handlers

import (
	"net/http/httptest"
	"os"
	"path/filepath"
	"testing"
)

func TestPrivateMediaIsNeverStored(t *testing.T) {
	file := filepath.Join(t.TempDir(), "national-card.jpg")
	if err := os.WriteFile(file, []byte("x"), 0o600); err != nil {
		t.Fatal(err)
	}
	w := httptest.NewRecorder()
	writeMediaFile(w, httptest.NewRequest("GET", "/m", nil), file)
	if got := w.Header().Get("Cache-Control"); got != "private, no-store" {
		t.Fatalf("Cache-Control %q", got)
	}
}

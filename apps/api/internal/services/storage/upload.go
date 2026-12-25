package storage

import (
	"errors"
	"fmt"
	"log"
	"os"
	"path/filepath"
)

// BaseDir is where uploads live. It has no default: writing personal documents
// to a guessed path is worse than failing.
func BaseDir() (string, error) {
	base := os.Getenv("UPLOAD_DIR")
	if base == "" {
		return "", errors.New("UPLOAD_DIR is not set")
	}
	return base, nil
}

// Upload writes under UPLOAD_DIR and returns the file path. Uploads include
// identity documents, so they never leave this server.
func Upload(bucket, path string, data []byte) (string, error) {
	base, err := BaseDir()
	if err != nil {
		return "", err
	}
	localPath := filepath.Join(base, bucket, path)
	if err := os.MkdirAll(filepath.Dir(localPath), 0700); err != nil {
		return "", fmt.Errorf("local dir: %w", err)
	}
	if err := os.WriteFile(localPath, data, 0600); err != nil {
		return "", fmt.Errorf("local write: %w", err)
	}
	log.Printf("[storage] saved to %s", localPath)
	return localPath, nil
}

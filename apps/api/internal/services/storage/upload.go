package storage

import (
	"bytes"
	"fmt"
	"io"
	"log"
	"net/http"
	"os"
	"path/filepath"
	"time"
)

func Upload(bucket, path string, data []byte) (publicURL string, err error) {
	supabaseURL := os.Getenv("SUPABASE_URL")
	serviceKey := os.Getenv("SUPABASE_SERVICE_ROLE_KEY")

	if supabaseURL == "" || serviceKey == "" {
		// Dev/local fallback: write under UPLOAD_DIR or next to the API binary tree.
		base := os.Getenv("UPLOAD_DIR")
		if base == "" {
			base = filepath.Join("/root/papeyk/apps/api/data", "uploads")
		}
		localDir := filepath.Join(base, bucket)
		if err := os.MkdirAll(localDir, 0755); err != nil {
			return "", fmt.Errorf("local mkdir: %w", err)
		}
		localPath := filepath.Join(localDir, path)
		if err := os.MkdirAll(filepath.Dir(localPath), 0755); err != nil {
			return "", fmt.Errorf("local dir: %w", err)
		}
		if err := os.WriteFile(localPath, data, 0644); err != nil {
			return "", fmt.Errorf("local write: %w", err)
		}
		log.Printf("[storage dev] saved to %s", localPath)
		return localPath, nil
	}

	uploadURL := fmt.Sprintf("%s/storage/v1/object/%s/%s", supabaseURL, bucket, path)
	req, err := http.NewRequest(http.MethodPut, uploadURL, bytes.NewReader(data))
	if err != nil {
		return "", fmt.Errorf("create request: %w", err)
	}
	req.Header.Set("Authorization", "Bearer "+serviceKey)
	req.Header.Set("Content-Type", "application/octet-stream")

	resp, err := http.DefaultClient.Do(req)
	if err != nil {
		return "", fmt.Errorf("upload request: %w", err)
	}
	defer resp.Body.Close()

	if resp.StatusCode >= 300 {
		body, _ := io.ReadAll(resp.Body)
		return "", fmt.Errorf("upload failed: %d %s", resp.StatusCode, string(body))
	}

	publicURL = fmt.Sprintf("%s/storage/v1/object/public/%s/%s", supabaseURL, bucket, path)
	return publicURL, nil
}

func SignedURL(bucket, path string, expires time.Duration) (string, error) {
	supabaseURL := os.Getenv("SUPABASE_URL")
	serviceKey := os.Getenv("SUPABASE_SERVICE_ROLE_KEY")

	if supabaseURL == "" || serviceKey == "" {
		return path, nil // dev fallback
	}

	signURL := fmt.Sprintf("%s/storage/v1/object/sign/%s/%s?expires=%d",
		supabaseURL, bucket, path, int(expires.Seconds()))

	req, err := http.NewRequest(http.MethodPost, signURL, nil)
	if err != nil {
		return "", fmt.Errorf("sign request: %w", err)
	}
	req.Header.Set("Authorization", "Bearer "+serviceKey)

	resp, err := http.DefaultClient.Do(req)
	if err != nil {
		return "", fmt.Errorf("sign request: %w", err)
	}
	defer resp.Body.Close()

	body, _ := io.ReadAll(resp.Body)
	return string(body), nil
}

// Package otp issues and checks one-time login codes. Codes are only ever
// stored as an HMAC of phone, purpose and code.
package otp

import (
	"context"
	"crypto/hmac"
	"crypto/rand"
	"crypto/sha256"
	"encoding/hex"
	"errors"
	"fmt"
	"math/big"
	"os"
	"sync"
	"time"
)

const (
	MaxAttempts = 5
	RateLimit   = 3
	RateWindow  = 1 * time.Hour
	CodeExpiry  = 2 * time.Minute
)

var (
	ErrRateLimited = errors.New("دفعات ارسال کد بیش از حد است. کمی بعد دوباره تلاش کنید")
	ErrNoCode      = errors.New("ابتدا کد تأیید را درخواست کنید")
	ErrExpired     = errors.New("کد منقضی شده. دوباره ارسال کنید")
	ErrTooMany     = errors.New("تعداد تلاش بیش از حد است. کد تازه بگیرید")
	ErrWrongCode   = errors.New("کد تأیید نادرست است")
)

// IsUserError reports whether err carries a message meant for the person.
func IsUserError(err error) bool {
	for _, e := range []error{ErrRateLimited, ErrNoCode, ErrExpired, ErrTooMany, ErrWrongCode} {
		if errors.Is(err, e) {
			return true
		}
	}
	return false
}

// Key identifies a code. UserID is set when the code belongs to a logged-in
// requester, such as a courier asking a guardian for consent.
type Key struct {
	Phone   string
	Purpose string
	UserID  string
}

type Store interface {
	// Issue saves a new code. With limit, it refuses a fourth code per phone per hour.
	Issue(ctx context.Context, k Key, code string, limit bool) (id string, err error)
	// Remove drops a code whose SMS never left, so it does not count.
	Remove(ctx context.Context, id string) error
	// Verify consumes the newest code for the key, counting failed attempts.
	Verify(ctx context.Context, k Key, code string) error
	// VerifiedSince reports whether userID proved access to phone recently.
	VerifiedSince(ctx context.Context, userID, phone, purpose string, since time.Time) (bool, error)
}

var DefaultStore Store = &MemoryStore{}

func GenerateOTP() (string, error) {
	n, err := rand.Int(rand.Reader, big.NewInt(1_000_000))
	if err != nil {
		return "", err
	}
	return fmt.Sprintf("%06d", n.Int64()), nil
}

// Hash binds a code to its phone and purpose with the server secret.
func Hash(phone, purpose, code string) string {
	mac := hmac.New(sha256.New, []byte("otp:"+os.Getenv("JWT_SECRET")))
	mac.Write([]byte(phone + "|" + purpose + "|" + code))
	return hex.EncodeToString(mac.Sum(nil))
}

type entry struct {
	Key
	hash       string
	attempts   int
	created    time.Time
	expires    time.Time
	verifiedAt time.Time
}

// MemoryStore is for tests; the server uses the Postgres store.
type MemoryStore struct {
	mu    sync.Mutex
	codes []*entry
}

func (s *MemoryStore) Issue(_ context.Context, k Key, code string, limit bool) (string, error) {
	s.mu.Lock()
	defer s.mu.Unlock()
	now := time.Now()
	if limit {
		n := 0
		for _, e := range s.codes {
			if e != nil && e.Phone == k.Phone && e.created.After(now.Add(-RateWindow)) {
				n++
			}
		}
		if n >= RateLimit {
			return "", ErrRateLimited
		}
	}
	s.codes = append(s.codes, &entry{Key: k, hash: Hash(k.Phone, k.Purpose, code), created: now, expires: now.Add(CodeExpiry)})
	return fmt.Sprint(len(s.codes) - 1), nil
}

func (s *MemoryStore) Remove(_ context.Context, id string) error {
	s.mu.Lock()
	defer s.mu.Unlock()
	var i int
	if _, err := fmt.Sscan(id, &i); err != nil || i < 0 || i >= len(s.codes) {
		return ErrNoCode
	}
	s.codes[i] = nil
	return nil
}

func (s *MemoryStore) Verify(_ context.Context, k Key, code string) error {
	s.mu.Lock()
	defer s.mu.Unlock()
	for i := len(s.codes) - 1; i >= 0; i-- {
		e := s.codes[i]
		if e == nil || e.Key != k {
			continue
		}
		// Only the newest code counts; using it retires the older ones.
		if !e.verifiedAt.IsZero() {
			return ErrNoCode
		}
		if time.Now().After(e.expires) {
			return ErrExpired
		}
		if e.attempts >= MaxAttempts {
			return ErrTooMany
		}
		e.attempts++
		if !hmac.Equal([]byte(e.hash), []byte(Hash(k.Phone, k.Purpose, code))) {
			return ErrWrongCode
		}
		e.verifiedAt = time.Now()
		return nil
	}
	return ErrNoCode
}

func (s *MemoryStore) VerifiedSince(_ context.Context, userID, phone, purpose string, since time.Time) (bool, error) {
	s.mu.Lock()
	defer s.mu.Unlock()
	for _, e := range s.codes {
		if e != nil && e.Key == (Key{phone, purpose, userID}) && e.verifiedAt.After(since) {
			return true, nil
		}
	}
	return false, nil
}

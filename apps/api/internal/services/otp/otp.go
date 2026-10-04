package otp

import (
	"crypto/rand"
	"fmt"
	"math/big"
	"sync"
	"time"
)

const (
	MaxAttempts = 5
	RateLimit   = 3
	RateWindow  = 1 * time.Hour
	CodeExpiry  = 2 * time.Minute
)

type entry struct {
	Code     string
	Phone    string
	Purpose  string
	Attempts int
	Expires  time.Time
	Consumed bool
}

type Store interface {
	Insert(phone, code, purpose string, expires time.Time)
	GetRecentCount(phone string, since time.Time) int
	Verify(phone, code, purpose string) (*entry, error)
}

type MemoryStore struct {
	mu    sync.Mutex
	codes []entry
}

var DefaultStore Store = &MemoryStore{}

func GenerateOTP() string {
	n, _ := rand.Int(rand.Reader, big.NewInt(1_000_000))
	return fmt.Sprintf("%06d", n.Int64())
}

func (s *MemoryStore) Insert(phone, code, purpose string, expires time.Time) {
	s.mu.Lock()
	defer s.mu.Unlock()
	s.codes = append(s.codes, entry{
		Code: code, Phone: phone, Purpose: purpose,
		Expires: expires, Consumed: false,
	})
}

func (s *MemoryStore) GetRecentCount(phone string, since time.Time) int {
	s.mu.Lock()
	defer s.mu.Unlock()
	var count int
	for _, e := range s.codes {
		if e.Phone == phone && e.Expires.After(since) {
			count++
		}
	}
	return count
}

func (s *MemoryStore) Verify(phone, code, purpose string) (*entry, error) {
	s.mu.Lock()
	defer s.mu.Unlock()

	for i := len(s.codes) - 1; i >= 0; i-- {
		e := &s.codes[i]
		if e.Phone != phone || e.Purpose != purpose || e.Consumed {
			continue
		}
		if time.Now().After(e.Expires) {
			return nil, fmt.Errorf("کد منقضی شده. دوباره ارسال کنید")
		}
		if e.Attempts >= MaxAttempts {
			return nil, fmt.Errorf("تعداد تلاش بیش از حد است. کمی بعد دوباره تلاش کنید")
		}
		if e.Code != code {
			e.Attempts++
			return nil, fmt.Errorf("کد تأیید نادرست است")
		}
		e.Consumed = true
		return e, nil
	}
	return nil, fmt.Errorf("ابتدا کد تأیید را درخواست کنید")
}

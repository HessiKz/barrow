package handlers

import (
	"net"
	"net/http"
	"net/netip"
	"strings"
	"sync"
	"time"
)

// limiter is an in-process sliding window. The API runs as a single instance.
type limiter struct {
	mu        sync.Mutex
	max       int
	window    time.Duration
	hits      map[string][]time.Time
	lastSweep time.Time
}

func newLimiter(max int, window time.Duration) *limiter {
	return &limiter{max: max, window: window, hits: map[string][]time.Time{}}
}

func (l *limiter) recent(key string, now time.Time) []time.Time {
	h := l.hits[key]
	i := 0
	for i < len(h) && now.Sub(h[i]) >= l.window {
		i++
	}
	return h[i:]
}

// Allow records an attempt and reports whether it is within the limit.
func (l *limiter) Allow(key string) bool {
	l.mu.Lock()
	defer l.mu.Unlock()
	now := time.Now()
	if now.Sub(l.lastSweep) > l.window {
		for k := range l.hits {
			if len(l.recent(k, now)) == 0 {
				delete(l.hits, k)
			}
		}
		l.lastSweep = now
	}
	h := l.recent(key, now)
	if len(h) >= l.max {
		l.hits[key] = h
		return false
	}
	l.hits[key] = append(h, now)
	return true
}

// full reports whether key has used its allowance, without recording anything.
func (l *limiter) full(key string) bool {
	l.mu.Lock()
	defer l.mu.Unlock()
	return len(l.recent(key, time.Now())) >= l.max
}

func (l *limiter) Reset(key string) {
	l.mu.Lock()
	defer l.mu.Unlock()
	delete(l.hits, key)
}

// clientIP is the browser's address as forwarded by the reverse proxy and the
// web server on this host. It returns "" when unknown, in which case per-IP
// limits are skipped rather than shared by every visitor.
func clientIP(r *http.Request) string {
	host, _, err := net.SplitHostPort(r.RemoteAddr)
	if err != nil {
		host = r.RemoteAddr
	}
	peer, err := netip.ParseAddr(host)
	if err != nil {
		return ""
	}
	if peer.IsLoopback() {
		parts := strings.Split(r.Header.Get("X-Forwarded-For"), ",")
		peer, err = netip.ParseAddr(strings.TrimSpace(parts[len(parts)-1]))
		if err != nil || peer.Unmap().IsLoopback() {
			return ""
		}
	}
	return peer.Unmap().String()
}

func allowIP(l *limiter, r *http.Request) bool {
	ip := clientIP(r)
	return ip == "" || l.Allow(limitKey(ip))
}

// limitKey groups IPv6 by /64, which one subscriber holds and can rotate within.
func limitKey(ip string) string {
	if a, err := netip.ParseAddr(ip); err == nil && a.Is6() {
		if p, err := a.Prefix(64); err == nil {
			return p.String()
		}
	}
	return ip
}

// LimitByClient refuses a client address that exceeds the limit.
func LimitByClient(l *limiter, next http.HandlerFunc) http.HandlerFunc {
	return func(w http.ResponseWriter, r *http.Request) {
		if !allowIP(l, r) {
			w.Header().Set("Retry-After", "60")
			writeErr(w, 429, tooManyFA)
			return
		}
		next(w, r)
	}
}

// Many mobile subscribers share one carrier address, so these are wide: they
// stop a script, not a busy neighbourhood.
var (
	MapsSearchLimit = newLimiter(600, time.Minute)
	MapsRouteLimit  = newLimiter(600, time.Minute)
)

const tooManyFA = "تعداد درخواست‌ها زیاد است. کمی بعد دوباره تلاش کنید"

// Per phone the limits are strict (also 3 codes an hour and 5 guesses a code,
// in package otp). Per address they are wide, because carriers share addresses.
var (
	passwordPhoneLimit = newLimiter(8, 15*time.Minute)
	passwordIPLimit    = newLimiter(300, 15*time.Minute)
	otpRequestIPLimit  = newLimiter(300, time.Hour)
	otpVerifyIPLimit   = newLimiter(600, 15*time.Minute)
	referralIPLimit    = newLimiter(600, 10*time.Minute)
	verifyIPLimit      = newLimiter(30, 10*time.Minute)
	chatUserLimit      = newLimiter(30, time.Minute)
)

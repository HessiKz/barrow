// Package upstream holds what every third-party map provider client shares: a
// circuit breaker, a request rate limit, bounded responses and a small cache.
package upstream

import (
	"context"
	"errors"
	"fmt"
	"io"
	"log"
	"net/http"
	"os"
	"strings"
	"sync"
	"time"
)

const (
	defaultUserAgent = "maps-client/1.0"
	maxBody          = 4 << 20

	// DefaultThreshold transient failures in a row open the breaker.
	DefaultThreshold = 3
	transientPause   = 45 * time.Second
	refusedPause     = 5 * time.Minute
)

var (
	// ErrCoolingDown means the breaker is open and no request was sent.
	ErrCoolingDown = errors.New("provider cooling down")
	// ErrBusy means our own rate limit for the provider is exhausted.
	ErrBusy = errors.New("provider rate limit reached")
	// ErrNoResult is a healthy answer that holds nothing usable.
	ErrNoResult = errors.New("no result")
)

// StatusError is a non-2xx answer from a provider.
type StatusError struct {
	Provider string
	Status   int
}

func (e *StatusError) Error() string { return fmt.Sprintf("%s: HTTP %d", e.Provider, e.Status) }

// UserAgent identifies us to providers; operators set MAPS_USER_AGENT.
func UserAgent() string {
	if v := strings.TrimSpace(os.Getenv("MAPS_USER_AGENT")); v != "" {
		return v
	}
	return defaultUserAgent
}

// State is a provider's health as reported on /api/health.
type State struct {
	Available bool   `json:"available"`
	Reason    string `json:"reason"`
}

// Provider is one upstream service. The zero value is not usable; see New.
type Provider struct {
	Name string

	env, def string
	client   *http.Client
	interval time.Duration // time to earn one request
	burst    int
	maxWait  time.Duration // how long a call may queue for the rate limit

	mu       sync.Mutex
	failures int
	until    time.Time
	reason   string
	refused  bool
	next     time.Time // theoretical arrival time of the rate limiter
}

// Config describes a provider.
type Config struct {
	Name    string
	Env     string // base URL override
	BaseURL string
	Timeout time.Duration
	// Interval and Burst bound the request rate; MaxWait queues instead of failing.
	Interval time.Duration
	Burst    int
	MaxWait  time.Duration
}

// New builds a provider client.
func New(c Config) *Provider {
	return &Provider{
		Name:     c.Name,
		env:      c.Env,
		def:      c.BaseURL,
		client:   &http.Client{Timeout: c.Timeout},
		interval: c.Interval,
		burst:    max(c.Burst, 1),
		maxWait:  c.MaxWait,
	}
}

// BaseURL is the configured endpoint without a trailing slash.
func (p *Provider) BaseURL() string {
	if v := strings.TrimSpace(os.Getenv(p.env)); v != "" {
		return strings.TrimRight(v, "/")
	}
	return p.def
}

// State reports whether the breaker currently lets calls through.
func (p *Provider) State() State {
	p.mu.Lock()
	defer p.mu.Unlock()
	if time.Now().Before(p.until) {
		return State{false, p.reason}
	}
	if p.failures > 0 {
		return State{true, "recent failures"}
	}
	return State{true, "ok"}
}

// Refused reports that the open breaker is due to the provider turning us away.
func (p *Provider) Refused() bool {
	p.mu.Lock()
	defer p.mu.Unlock()
	return p.refused && time.Now().Before(p.until)
}

// Reset closes the breaker and refills the rate limit.
func (p *Provider) Reset() {
	p.mu.Lock()
	defer p.mu.Unlock()
	p.failures, p.until, p.reason, p.refused, p.next = 0, time.Time{}, "", false, time.Time{}
}

// reserve takes a rate-limit slot and returns how long to wait for it.
func (p *Provider) reserve() (time.Duration, bool) {
	if p.interval <= 0 {
		return 0, true
	}
	p.mu.Lock()
	defer p.mu.Unlock()
	now := time.Now()
	next := p.next
	if next.Before(now) {
		next = now
	}
	wait := next.Sub(now) - time.Duration(p.burst-1)*p.interval
	if wait > p.maxWait {
		return 0, false
	}
	p.next = next.Add(p.interval)
	return max(wait, 0), true
}

func (p *Provider) succeed() {
	p.mu.Lock()
	defer p.mu.Unlock()
	if p.reason != "" {
		log.Printf("maps: %s recovered", p.Name)
	}
	p.failures, p.until, p.reason, p.refused = 0, time.Time{}, "", false
}

func (p *Provider) fail(err error) {
	p.mu.Lock()
	defer p.mu.Unlock()
	p.failures++
	var se *StatusError
	refused := errors.As(err, &se) && (se.Status == 401 || se.Status == 403 || se.Status == 429)
	if !refused && p.failures < DefaultThreshold {
		return
	}
	pause, reason := transientPause, "cooling down after repeated failures"
	if refused {
		pause, reason = refusedPause, "cooling down after being refused or rate limited"
	}
	if p.reason == "" {
		log.Printf("maps: %s disabled for %s: %v", p.Name, pause, err)
	}
	p.until, p.reason, p.refused = time.Now().Add(pause), reason, refused
}

// Do sends GET pathAndQuery and hands the answer to parse. parse returns nil on
// success, ErrNoResult when the provider is healthy but has nothing, and any
// other error for an unusable answer, which counts against the breaker.
// force skips the breaker, for when every alternative is cooling down too.
func (p *Provider) Do(ctx context.Context, pathAndQuery string, force bool, parse func(status int, body []byte) error) error {
	if !force && !p.State().Available {
		return ErrCoolingDown
	}
	wait, ok := p.reserve()
	if !ok {
		return ErrBusy
	}
	if wait > 0 {
		select {
		case <-time.After(wait):
		case <-ctx.Done():
			return ctx.Err()
		}
	}
	req, err := p.request(ctx, pathAndQuery)
	if err != nil {
		return err
	}
	err = p.roundTrip(req, parse)
	switch {
	case err == nil || errors.Is(err, ErrNoResult):
		p.succeed()
	case ctx.Err() == nil: // our caller giving up says nothing about the provider
		p.fail(err)
	}
	return err
}

// DoAside is Do for requests we can do without. It shares the rate limit but
// gives up at once when there is no room, and whatever the answer, it never
// opens or closes the breaker. It still stays away while the breaker is open.
func (p *Provider) DoAside(ctx context.Context, pathAndQuery string, parse func(status int, body []byte) error) error {
	if !p.State().Available {
		return ErrCoolingDown
	}
	if !p.reserveNow() {
		return ErrBusy
	}
	req, err := p.request(ctx, pathAndQuery)
	if err != nil {
		return err
	}
	return p.roundTrip(req, parse)
}

// reserveNow takes a rate-limit slot only if no waiting is needed.
func (p *Provider) reserveNow() bool {
	if p.interval <= 0 {
		return true
	}
	p.mu.Lock()
	defer p.mu.Unlock()
	now := time.Now()
	next := p.next
	if next.Before(now) {
		next = now
	}
	if next.Sub(now) > time.Duration(p.burst-1)*p.interval {
		return false
	}
	p.next = next.Add(p.interval)
	return true
}

func (p *Provider) request(ctx context.Context, pathAndQuery string) (*http.Request, error) {
	req, err := http.NewRequestWithContext(ctx, http.MethodGet, p.BaseURL()+pathAndQuery, nil)
	if err != nil {
		return nil, fmt.Errorf("%s: bad request: %w", p.Name, err)
	}
	req.Header.Set("User-Agent", UserAgent())
	req.Header.Set("Accept", "application/json")
	return req, nil
}

func (p *Provider) roundTrip(req *http.Request, parse func(int, []byte) error) error {
	resp, err := p.client.Do(req)
	if err != nil {
		// url.Error would put the query (a user's position) into the logs.
		if u := errors.Unwrap(err); u != nil {
			err = u
		}
		return fmt.Errorf("%s: %w", p.Name, err)
	}
	defer resp.Body.Close()
	body, err := io.ReadAll(io.LimitReader(resp.Body, maxBody+1))
	if err != nil {
		return fmt.Errorf("%s: read: %w", p.Name, err)
	}
	if len(body) > maxBody {
		return fmt.Errorf("%s: response too large", p.Name)
	}
	// 400 goes to parse: routing engines use it to say "no path".
	if resp.StatusCode >= 300 && resp.StatusCode != http.StatusBadRequest {
		return &StatusError{p.Name, resp.StatusCode}
	}
	if err := parse(resp.StatusCode, body); err != nil {
		if errors.Is(err, ErrNoResult) {
			return fmt.Errorf("%s: %w", p.Name, err)
		}
		return fmt.Errorf("%s: unusable answer: %w", p.Name, err)
	}
	return nil
}

// Package push delivers Web Push messages. Subscription endpoints come from
// browsers, so every connection is restricted to public addresses.
package push

import (
	"bytes"
	"cmp"
	"context"
	"errors"
	"fmt"
	"io"
	"net"
	"net/http"
	"net/netip"
	"net/url"
	"os"
	"strings"
	"syscall"
	"time"

	webpush "github.com/SherClockHolmes/webpush-go"
)

// ErrGone means the subscription expired and must be deleted.
var ErrGone = errors.New("push subscription gone")

var ErrBadEndpoint = errors.New("invalid push endpoint")

var reserved = []netip.Prefix{
	netip.MustParsePrefix("0.0.0.0/8"),
	netip.MustParsePrefix("100.64.0.0/10"),
	netip.MustParsePrefix("192.0.0.0/24"),
	netip.MustParsePrefix("198.18.0.0/15"),
	netip.MustParsePrefix("240.0.0.0/4"),
	netip.MustParsePrefix("64:ff9b::/96"),
	netip.MustParsePrefix("2002::/16"),
	netip.MustParsePrefix("2001::/32"),      // Teredo
	netip.MustParsePrefix("64:ff9b:1::/48"), // local NAT64
	netip.MustParsePrefix("::/96"),          // IPv4-compatible
	netip.MustParsePrefix("100::/64"),       // discard
	netip.MustParsePrefix("fec0::/10"),      // old site-local
}

func publicIP(ip netip.Addr) bool {
	ip = ip.Unmap()
	if !ip.IsValid() || !ip.IsGlobalUnicast() || ip.IsPrivate() || ip.IsLoopback() || ip.IsLinkLocalUnicast() {
		return false
	}
	for _, p := range reserved {
		if p.Contains(ip) {
			return false
		}
	}
	return true
}

// ValidateEndpoint rejects anything that is not an https URL on a public host.
func ValidateEndpoint(raw string) error {
	if len(raw) > 2048 {
		return ErrBadEndpoint
	}
	u, err := url.Parse(raw)
	if err != nil || u.Scheme != "https" || u.User != nil || u.Hostname() == "" {
		return ErrBadEndpoint
	}
	if p := u.Port(); p != "" && p != "443" {
		return ErrBadEndpoint
	}
	host := strings.ToLower(strings.TrimSuffix(u.Hostname(), "."))
	if ip, err := netip.ParseAddr(host); err == nil {
		if !publicIP(ip) {
			return ErrBadEndpoint
		}
		return nil
	}
	if !strings.Contains(host, ".") || strings.HasSuffix(host, ".localhost") ||
		strings.HasSuffix(host, ".local") || strings.HasSuffix(host, ".internal") {
		return ErrBadEndpoint
	}
	return nil
}

// guardedDial runs after DNS resolution, so a name that points inward is refused too.
func guardedDial(_, address string, _ syscall.RawConn) error {
	ap, err := netip.ParseAddrPort(address)
	if err != nil || !publicIP(ap.Addr()) {
		return ErrBadEndpoint
	}
	return nil
}

// HTTPClient is what reaches push services. Tests replace it.
var HTTPClient = &http.Client{
	Timeout: 10 * time.Second,
	Transport: &http.Transport{
		DialContext:         (&net.Dialer{Timeout: 5 * time.Second, Control: guardedDial}).DialContext,
		TLSHandshakeTimeout: 5 * time.Second,
		MaxIdleConns:        20,
		IdleConnTimeout:     time.Minute,
	},
	CheckRedirect: func(*http.Request, []*http.Request) error { return http.ErrUseLastResponse },
}

type Config struct {
	PublicKey, PrivateKey, Subject string
	// TTL is how many seconds the push service may hold a message; 0 is an hour.
	TTL int
}

func FromEnv() (Config, bool) {
	c := Config{
		PublicKey:  strings.TrimSpace(os.Getenv("VAPID_PUBLIC_KEY")),
		PrivateKey: strings.TrimSpace(os.Getenv("VAPID_PRIVATE_KEY")),
		Subject:    strings.TrimPrefix(strings.TrimSpace(os.Getenv("VAPID_SUBJECT")), "mailto:"),
	}
	if c.Subject == "" {
		c.Subject = "admin@localhost"
	}
	return c, c.PublicKey != "" && c.PrivateKey != ""
}

// Send delivers one encrypted payload.
func Send(ctx context.Context, cfg Config, endpoint, p256dh, auth string, payload []byte) error {
	// The library pads the slice in place, so parallel sends each need a copy.
	resp, err := webpush.SendNotificationWithContext(ctx, bytes.Clone(payload),
		&webpush.Subscription{Endpoint: endpoint, Keys: webpush.Keys{P256dh: p256dh, Auth: auth}},
		&webpush.Options{
			HTTPClient:      HTTPClient,
			Subscriber:      cfg.Subject,
			VAPIDPublicKey:  cfg.PublicKey,
			VAPIDPrivateKey: cfg.PrivateKey,
			TTL:             cmp.Or(cfg.TTL, 3600),
		})
	if err != nil {
		return err
	}
	defer resp.Body.Close()
	_, _ = io.Copy(io.Discard, io.LimitReader(resp.Body, 4096))
	if resp.StatusCode == http.StatusNotFound || resp.StatusCode == http.StatusGone {
		return ErrGone
	}
	if resp.StatusCode >= 300 {
		return fmt.Errorf("push service status %d", resp.StatusCode)
	}
	return nil
}

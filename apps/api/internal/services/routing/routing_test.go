package routing

import (
	"encoding/json"
	"io"
	"math"
	"net/http"
	"net/http/httptest"
	"strings"
	"sync/atomic"
	"testing"
	"time"

	"github.com/barrow/api/internal/services/maps/upstream"
)

// encode is the inverse of decodePolyline, to build fake Valhalla answers.
func encode(coords [][2]float64) string {
	var b strings.Builder
	var prev [2]int64
	for _, c := range coords {
		for i, v := range c {
			n := int64(math.Round(v * 1e6))
			d := (n - prev[i]) << 1
			if n < prev[i] {
				d = ^d
			}
			prev[i] = n
			for d >= 0x20 {
				b.WriteByte(byte((0x20 | (d & 0x1f)) + 63))
				d >>= 5
			}
			b.WriteByte(byte(d + 63))
		}
	}
	return b.String()
}

const osrmOK = `{"code":"Ok","routes":[{"distance":1500,"duration":1100,"geometry":{"coordinates":[[51.338,35.7],[51.35,35.701]]}}]}`

func fake(t *testing.T, env string, status int, body string) *atomic.Int32 {
	t.Helper()
	hits := new(atomic.Int32)
	srv := httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		hits.Add(1)
		if r.Header.Get("User-Agent") != "test-agent" {
			t.Errorf("User-Agent = %q", r.Header.Get("User-Agent"))
		}
		w.WriteHeader(status)
		_, _ = io.WriteString(w, body)
	}))
	t.Cleanup(srv.Close)
	t.Setenv(env, srv.URL)
	return hits
}

func setup(t *testing.T) {
	t.Setenv("MAPS_USER_AGENT", "test-agent")
	ResetForTest()
	t.Cleanup(ResetForTest)
}

func valhallaBody(km float64) string {
	shape := encode([][2]float64{{35.7, 51.338}, {35.7005, 51.344}, {35.701, 51.35}})
	b, _ := json.Marshal(map[string]any{"trip": map[string]any{
		"summary": map[string]any{"length": km, "time": 1000},
		"legs":    []any{map[string]any{"shape": shape}},
	}})
	return string(b)
}

func route() (*RouteResult, error) { return GetWalkingRoute(35.7, 51.338, 35.701, 51.35) }

func TestDecodePolylinePrecision6(t *testing.T) {
	in := [][2]float64{{35.699739, 51.338097}, {35.6, 51.2}, {-0.000001, -179.999999}}
	got, err := decodePolyline(encode(in), 6)
	if err != nil || len(got) != 3 {
		t.Fatalf("got %v, %v", got, err)
	}
	for i := range got {
		if math.Abs(got[i][0]-in[i][0]) > 1e-9 || math.Abs(got[i][1]-in[i][1]) > 1e-9 {
			t.Fatalf("point %d = %v, want %v", i, got[i], in[i])
		}
	}
	// The reference vector of the format, at precision 5.
	ref, err := decodePolyline("_p~iF~ps|U_ulLnnqC_mqNvxq`@", 5)
	if err != nil || len(ref) != 3 || ref[0][0] != 38.5 || ref[0][1] != -120.2 {
		t.Fatalf("reference vector: %v %v", ref, err)
	}
	for _, bad := range []string{"_", "_p~iF", "\x01\x01", strings.Repeat("~", 30)} {
		if _, err := decodePolyline(bad, 6); err == nil {
			t.Errorf("%q: expected error", bad)
		}
	}
}

func TestValhallaIsPrimaryAndCached(t *testing.T) {
	setup(t)
	v := fake(t, "MAPS_VALHALLA_URL", 200, valhallaBody(1.5))
	o := fake(t, "MAPS_OSRM_URL", 200, osrmOK)
	for range 3 {
		r, err := route()
		if err != nil {
			t.Fatal(err)
		}
		if r.Provider != "valhalla" || r.DistanceMeters != 1500 || r.DurationSec != 1000 || len(r.Coords) != 3 || r.Coords[0][0] != 35.7 {
			t.Fatalf("route %+v", r)
		}
	}
	if v.Load() != 1 || o.Load() != 0 {
		t.Fatalf("hits valhalla=%d osrm=%d", v.Load(), o.Load())
	}
}

func TestFallsBackOnErrorsAndBadRoutes(t *testing.T) {
	cases := map[string]struct {
		status int
		body   string
	}{
		"server error":   {500, "boom"},
		"not json":       {200, "<html>"},
		"implausible":    {200, valhallaBody(400)},
		"no path":        {400, `{"error_code":442}`},
		"empty geometry": {200, `{"trip":{"summary":{"length":1.5,"time":9},"legs":[{"shape":""}]}}`},
	}
	for name, c := range cases {
		t.Run(name, func(t *testing.T) {
			setup(t)
			fake(t, "MAPS_VALHALLA_URL", c.status, c.body)
			fake(t, "MAPS_OSRM_URL", 200, osrmOK)
			r, err := route()
			if err != nil {
				t.Fatal(err)
			}
			if r.Provider != "osrm" || r.Coords[0][0] != 35.7 || r.Coords[0][1] != 51.338 {
				t.Fatalf("route %+v", r)
			}
		})
	}
}

func TestValidationRejectsRouteElsewhere(t *testing.T) {
	setup(t)
	fake(t, "MAPS_VALHALLA_URL", 500, "")
	fake(t, "MAPS_OSRM_URL", 200, osrmOK)
	if _, err := GetWalkingRoute(29.61, 52.54, 29.62, 52.55); err == nil {
		t.Fatal("a route in Tehran must not be accepted for points in Shiraz")
	}
}

func TestTimeoutFallsBack(t *testing.T) {
	setup(t)
	release := make(chan struct{})
	srv := httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) { <-release }))
	t.Cleanup(func() { close(release); srv.Close() })
	t.Setenv("MAPS_VALHALLA_URL", srv.URL)
	fake(t, "MAPS_OSRM_URL", 200, osrmOK)

	old := Valhalla
	Valhalla = upstream.New(upstream.Config{Name: "valhalla", Env: "MAPS_VALHALLA_URL", Timeout: 100 * time.Millisecond})
	t.Cleanup(func() { Valhalla = old })

	start := time.Now()
	r, err := route()
	if err != nil || r.Provider != "osrm" {
		t.Fatalf("%+v %v", r, err)
	}
	if time.Since(start) > 2*time.Second {
		t.Fatal("timeout not applied")
	}
}

func TestBreakerStopsCallingAFailingProvider(t *testing.T) {
	for status, want := range map[int]int32{429: 1, 503: upstream.DefaultThreshold} {
		setup(t)
		v := fake(t, "MAPS_VALHALLA_URL", status, "")
		fake(t, "MAPS_OSRM_URL", 200, osrmOK)
		for range 6 {
			cache.Clear()
			OSRM.Reset()
			if _, err := route(); err != nil {
				t.Fatal(err)
			}
		}
		if v.Load() != want {
			t.Fatalf("status %d: hits = %d, want %d", status, v.Load(), want)
		}
		if Valhalla.State().Available {
			t.Fatalf("status %d: breaker should be open", status)
		}
	}
}

// Flaky providers are still tried when nothing else is left; one that refused
// us is not.
func TestBothBreakersOpen(t *testing.T) {
	setup(t)
	v := fake(t, "MAPS_VALHALLA_URL", 500, "")
	o := fake(t, "MAPS_OSRM_URL", 429, "")
	for range 5 {
		if _, err := route(); err == nil {
			t.Fatal("expected failure")
		}
	}
	if o.Load() != 1 {
		t.Fatalf("osrm refused us but was hit %d times", o.Load())
	}
	if v.Load() != 5 {
		t.Fatalf("valhalla hits = %d, want 5", v.Load())
	}
}

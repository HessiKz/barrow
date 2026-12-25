package routing

import (
	"context"
	"errors"
	"io"
	"net/http"
	"net/http/httptest"
	"strconv"
	"strings"
	"sync/atomic"
	"testing"
	"time"

	"github.com/barrow/api/internal/dispatch"
	"github.com/barrow/api/internal/services/maps/upstream"
)

var (
	pickup   = dispatch.Point{Lat: 35.700, Lng: 51.400}
	couriers = []dispatch.Point{{Lat: 35.701, Lng: 51.400}, {Lat: 35.702, Lng: 51.400}}
)

func matrixServer(t *testing.T, delay time.Duration, status int, body string) *atomic.Int32 {
	t.Helper()
	setup(t)
	reset := func() {
		matrixCache.Clear()
		matrixNext = time.Time{}
	}
	reset()
	t.Cleanup(reset)
	hits := new(atomic.Int32)
	srv := httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		hits.Add(1)
		if r.URL.Path != "/sources_to_targets" || r.Header.Get("User-Agent") != "test-agent" {
			t.Errorf("path %q, agent %q", r.URL.Path, r.Header.Get("User-Agent"))
		}
		if q := r.URL.Query().Get("json"); !strings.Contains(q, `"costing":"pedestrian"`) || !strings.Contains(q, `"walking_speed":3.8`) {
			t.Errorf("query %s", q)
		}
		select {
		case <-time.After(delay):
		case <-r.Context().Done():
		}
		w.WriteHeader(status)
		_, _ = io.WriteString(w, body)
	}))
	t.Cleanup(srv.Close)
	t.Setenv("MAPS_VALHALLA_URL", srv.URL)
	return hits
}

func ask(t *testing.T) ([]dispatch.Leg, error) {
	t.Helper()
	legs, err := PickupMatrix(context.Background(), "hand_cart", couriers, pickup)
	if len(legs) != len(couriers) {
		t.Fatalf("%d legs", len(legs))
	}
	return legs, err
}

const matrixOK = `{"units":"kilometers","sources_to_targets":[[{"distance":0.15,"time":142,"from_index":0,"to_index":0}],[{"distance":0.3,"time":284,"from_index":1,"to_index":0}]]}`

func TestMatrixAnswersAndCaches(t *testing.T) {
	hits := matrixServer(t, 0, 200, matrixOK)
	for range 3 {
		legs, err := ask(t)
		if err != nil || legs[0] != (dispatch.Leg{Seconds: 142, Meters: 150, Source: "road"}) || legs[1].Meters != 300 {
			t.Fatalf("%+v %v", legs, err)
		}
	}
	if hits.Load() != 1 {
		t.Fatalf("%d calls", hits.Load())
	}
	// Another pickup within 5 s gets no call.
	legs, err := PickupMatrix(context.Background(), "hand_cart", couriers, dispatch.Point{Lat: 35.71, Lng: 51.4})
	if !errors.Is(err, ErrMatrixLimited) || legs[0].Source != "" || hits.Load() != 1 {
		t.Fatalf("%+v %v", legs, err)
	}
}

func TestMatrixPartialNulls(t *testing.T) {
	matrixServer(t, 0, 200, `{"sources_to_targets":[[{"distance":null,"time":null}],[{"distance":0.3,"time":284}]]}`)
	legs, err := ask(t)
	if err != nil || legs[0].Source != "" || legs[1].Source != "road" {
		t.Fatalf("%+v %v", legs, err)
	}
}

func TestMatrixImplausiblePair(t *testing.T) {
	matrixServer(t, 0, 200, `{"sources_to_targets":[[{"distance":90,"time":100}],[{"distance":0.3,"time":0}]]}`)
	legs, err := ask(t)
	if err != nil || legs[0].Source != "" || legs[1].Source != "" {
		t.Fatalf("%+v %v", legs, err)
	}
}

func TestMatrixFailures(t *testing.T) {
	old := matrixTimeout
	matrixTimeout = 100 * time.Millisecond
	t.Cleanup(func() { matrixTimeout = old })
	cases := []struct {
		name   string
		delay  time.Duration
		status int
		body   string
	}{
		{"slow", time.Second, 200, matrixOK},
		{"refused", 0, 429, `{}`},
		{"server error", 0, 500, `{}`},
		{"not json", 0, 200, `<html>`},
		{"wrong shape", 0, 200, `{"sources_to_targets":[[]]}`},
		{"wrong index", 0, 200, `{"sources_to_targets":[[{"from_index":1}],[{}]]}`},
		{"no matrix", 0, 400, `{"error_code":154}`},
	}
	for _, c := range cases {
		t.Run(c.name, func(t *testing.T) {
			hits := matrixServer(t, c.delay, c.status, c.body)
			legs, err := ask(t)
			if err == nil || legs[0].Source != "" || legs[1].Source != "" {
				t.Fatalf("%+v %v", legs, err)
			}
			// It backs off rather than asking again.
			matrixNext = matrixNext.Add(-matrixInterval)
			if _, err := ask(t); !errors.Is(err, ErrMatrixLimited) || hits.Load() != 1 {
				t.Fatalf("%v, %d calls", err, hits.Load())
			}
			if s := Valhalla.State(); !s.Available || s.Reason != "ok" {
				t.Errorf("the routes' breaker moved: %+v", s)
			}
		})
	}
}

func TestMatrixUnusableAnswersSpareTheBreaker(t *testing.T) {
	matrixServer(t, 0, 200, `<html>`)
	for range 5 {
		matrixNext = time.Time{}
		_, _ = ask(t)
	}
	if s := Valhalla.State(); !s.Available || s.Reason != "ok" {
		t.Fatalf("%+v", s)
	}
}

func TestMatrixLimits(t *testing.T) {
	hits := matrixServer(t, 0, 200, matrixOK)
	six := make([]dispatch.Point, 6)
	if _, err := PickupMatrix(context.Background(), "hand_cart", six, pickup); err == nil || hits.Load() != 0 {
		t.Fatalf("six couriers: %v", err)
	}
	// Quotes that used up the rate limit win over the matrix.
	for range 5 {
		_ = Valhalla.Do(context.Background(), "/sources_to_targets?json="+`{"costing":"pedestrian","walking_speed":3.8}`, false, func(int, []byte) error { return nil })
	}
	n := hits.Load()
	legs, err := ask(t)
	if err == nil || legs[0].Source != "" || hits.Load() != n {
		t.Fatalf("%+v %v", legs, err)
	}
}

func TestRoutesGoOutAfterMatrixIsRefused(t *testing.T) {
	line := encode([][2]float64{{35.700, 51.400}, {35.701, 51.400}})
	route := `{"trip":{"summary":{"length":0.12,"time":90},"legs":[{"shape":` + strconv.Quote(line) + `}]}}`
	for _, status := range []int{429, 503} {
		t.Run(strconv.Itoa(status), func(t *testing.T) {
			setup(t)
			matrixCache.Clear()
			matrixNext = time.Time{}
			t.Cleanup(func() { matrixNext = time.Time{} })
			var matrix, routes atomic.Int32
			srv := httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
				if r.URL.Path == "/sources_to_targets" {
					matrix.Add(1)
					w.WriteHeader(status)
					return
				}
				routes.Add(1)
				_, _ = io.WriteString(w, route)
			}))
			defer srv.Close()
			t.Setenv("MAPS_VALHALLA_URL", srv.URL)
			// More failures than would open the breaker.
			for range upstream.DefaultThreshold {
				matrixNext = time.Time{}
				if _, err := ask(t); err == nil {
					t.Fatal("no error")
				}
			}
			got, err := GetWalkingRoute(35.700, 51.400, 35.701, 51.400)
			if err != nil || got.Provider != "valhalla" || routes.Load() != 1 || int(matrix.Load()) != upstream.DefaultThreshold {
				t.Fatalf("%+v %v, %d routes, %d matrix calls", got, err, routes.Load(), matrix.Load())
			}
		})
	}
}

package maps

import (
	"context"
	"io"
	"net/http"
	"net/http/httptest"
	"sync/atomic"
	"testing"

	"github.com/barrow/api/internal/services/routing"
)

const (
	photonHit   = `{"features":[{"properties":{"name":"ميدان آزادي 2","district":"منطقه ۹","city":"تهران","countrycode":"IR"},"geometry":{"coordinates":[51.3375,35.6997]}}]}`
	photonEmpty = `{"features":[]}`
	nomSearch   = `[{"lat":"29.61","lon":"52.54","name":"ارگ كريم خان","address":{"road":"زند","city":"شیراز"}}]`
	nomReverse  = `{"lat":"29.61","lon":"52.54","name":"","address":{"road":"خیابان زند","city":"شیراز"}}`
)

func fake(t *testing.T, env string, status int, body string) *atomic.Int32 {
	t.Helper()
	hits := new(atomic.Int32)
	srv := httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		hits.Add(1)
		w.WriteHeader(status)
		_, _ = io.WriteString(w, body)
	}))
	t.Cleanup(srv.Close)
	t.Setenv(env, srv.URL)
	return hits
}

func setup(t *testing.T) {
	reset := func() {
		photon.Reset()
		nominatim.Reset()
		searchCache.Clear()
		reverseCache.Clear()
		routing.ResetForTest()
	}
	reset()
	t.Cleanup(reset)
}

func TestNormalizeText(t *testing.T) {
	if got := NormalizeText("  خيابان  كوشك ١٢ 3 "); got != "خیابان کوشک ۱۲ ۳" {
		t.Fatalf("got %q", got)
	}
}

func TestSearchNormalisesAndCaches(t *testing.T) {
	setup(t)
	p := fake(t, "MAPS_PHOTON_URL", 200, photonHit)
	for range 2 {
		r, err := SearchAddress("آزادي", 35.7, 51.4)
		if err != nil || len(r) != 1 {
			t.Fatalf("%v %v", r, err)
		}
		if r[0].Label != "میدان آزادی ۲" || r[0].Lat != 35.6997 || r[0].Lng != 51.3375 || r[0].Address != "تهران، منطقه ۹" {
			t.Fatalf("%+v", r[0])
		}
	}
	if p.Load() != 1 {
		t.Fatalf("photon hits = %d", p.Load())
	}
}

// Nominatim must never see type-ahead traffic.
func TestSearchFallbackOnlyWhenSubmitted(t *testing.T) {
	for name, c := range map[string]struct {
		status int
		body   string
	}{"down": {502, ""}, "empty": {200, photonEmpty}} {
		t.Run(name, func(t *testing.T) {
			setup(t)
			fake(t, "MAPS_PHOTON_URL", c.status, c.body)
			n := fake(t, "MAPS_NOMINATIM_URL", 200, nomSearch)
			_, _ = SearchAddress("ارگ", 29.6, 52.5)
			if n.Load() != 0 {
				t.Fatal("autocomplete reached nominatim")
			}
			r, err := Search(context.Background(), "ارگ", 29.6, 52.5, true)
			if err != nil || len(r) != 1 || r[0].Label != "ارگ کریم خان" {
				t.Fatalf("%v %v", r, err)
			}
		})
	}
}

func TestReverseFallsBackToNominatim(t *testing.T) {
	setup(t)
	fake(t, "MAPS_PHOTON_URL", 500, "")
	n := fake(t, "MAPS_NOMINATIM_URL", 200, nomReverse)
	for range 2 {
		r, err := ReverseGeocode(29.61, 52.54)
		if err != nil || r.Label != "خیابان زند" || r.Lat != 29.61 {
			t.Fatalf("%+v %v", r, err)
		}
	}
	if n.Load() != 1 {
		t.Fatalf("nominatim hits = %d (must be cached)", n.Load())
	}
}

func TestProviderStates(t *testing.T) {
	setup(t)
	fake(t, "MAPS_PHOTON_URL", 429, "")
	_, _ = SearchAddress("x y", 35.7, 51.4)
	s := ProviderStates()
	if len(s) != 4 || s["photon"].Available || !s["nominatim"].Available || !s["valhalla"].Available || !s["osrm"].Available {
		t.Fatalf("%+v", s)
	}
}

func TestReversePrefersStreetOverShop(t *testing.T) {
	setup(t)
	fake(t, "MAPS_PHOTON_URL", 200, `{"features":[
		{"properties":{"name":"c-pay","osm_type":"N","osm_key":"amenity","osm_value":"atm","type":"house","city":"شیراز"},"geometry":{"coordinates":[52.545,29.6212]}},
		{"properties":{"name":"سعدی","osm_type":"W","osm_key":"highway","osm_value":"residential","type":"street","district":"منطقه ۸","city":"شیراز"},"geometry":{"coordinates":[52.545,29.6213]}}]}`)
	r, err := ReverseGeocode(29.6212, 52.545)
	if err != nil || r.Label != "سعدی" || r.Address != "شیراز، منطقه ۸، سعدی" {
		t.Fatalf("%+v %v", r, err)
	}
}

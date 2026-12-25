// Package maps provides address search, reverse geocoding and walking routes
// from OpenStreetMap services, each with a fallback.
package maps

import (
	"context"
	"errors"
	"fmt"
	"time"

	"github.com/barrow/api/internal/services/maps/upstream"
	"github.com/barrow/api/internal/services/routing"
)

// SearchResult is one place.
type SearchResult struct {
	Label   string  `json:"label"`
	Address string  `json:"address"`
	Lat     float64 `json:"lat"`
	Lng     float64 `json:"lng"`
}

// DirectionResult is a walking route; Coords are [lat, lng] pairs.
type DirectionResult struct {
	DistanceMeters int         `json:"distanceMeters"`
	DurationSec    int         `json:"durationSec"`
	Coords         [][]float64 `json:"coords"`
	Provider       string      `json:"provider"`
}

var (
	photon = upstream.New(upstream.Config{
		Name: "photon", Env: "MAPS_PHOTON_URL", BaseURL: "https://photon.komoot.io",
		Timeout: 5 * time.Second, Interval: 200 * time.Millisecond, Burst: 10,
	})
	// Nominatim's usage policy: at most one request a second, results cached,
	// never for autocomplete. Calls queue briefly rather than break that.
	nominatim = upstream.New(upstream.Config{
		Name: "nominatim", Env: "MAPS_NOMINATIM_URL", BaseURL: "https://nominatim.openstreetmap.org",
		Timeout: 6 * time.Second, Interval: 1100 * time.Millisecond, Burst: 1, MaxWait: 3 * time.Second,
	})

	searchCache  = upstream.NewCache[[]SearchResult](10*time.Minute, 500)
	reverseCache = upstream.NewCache[SearchResult](24*time.Hour, 10000)
)

// ProviderStates reports each provider's breaker for /api/health.
func ProviderStates() map[string]upstream.State {
	out := map[string]upstream.State{}
	for _, p := range []*upstream.Provider{photon, nominatim, routing.Valhalla, routing.OSRM} {
		out[p.Name] = p.State()
	}
	return out
}

// GetWalkingRoute returns a validated walking route from Valhalla or OSRM.
func GetWalkingRoute(originLat, originLng, destLat, destLng float64) (*DirectionResult, error) {
	r, err := routing.GetWalkingRoute(originLat, originLng, destLat, destLng)
	if err != nil {
		return nil, err
	}
	return &DirectionResult{r.DistanceMeters, r.DurationSec, r.Coords, r.Provider}, nil
}

// SearchAddress is the type-ahead search: Photon only. lat/lng bias results.
func SearchAddress(query string, lat, lng float64) ([]SearchResult, error) {
	return Search(context.Background(), query, lat, lng, false)
}

// Search adds a Nominatim fallback when the user explicitly submitted the
// query. Nominatim forbids autocomplete, so keystrokes never reach it.
func Search(ctx context.Context, query string, lat, lng float64, submitted bool) ([]SearchResult, error) {
	query = NormalizeText(query)
	if query == "" {
		return []SearchResult{}, nil
	}
	key := fmt.Sprintf("%s|%.2f,%.2f", query, lat, lng)
	if r, ok := searchCache.Get(key); ok && (len(r) > 0 || !submitted) {
		return r, nil
	}
	results, err := photonSearch(ctx, query, lat, lng)
	if submitted && (err != nil || len(results) == 0) {
		fallback, ferr := nominatimSearch(ctx, query, lat, lng)
		switch {
		case ferr == nil:
			results, err = fallback, nil
		case err != nil:
			err = errors.Join(err, ferr)
		}
	}
	if err != nil {
		return nil, err
	}
	searchCache.Put(key, results)
	return results, nil
}

// ReverseGeocode names a point: Photon, then Nominatim.
func ReverseGeocode(lat, lng float64) (*SearchResult, error) {
	return Reverse(context.Background(), lat, lng)
}

// Reverse is ReverseGeocode with cancellation.
func Reverse(ctx context.Context, lat, lng float64) (*SearchResult, error) {
	key := fmt.Sprintf("%.5f,%.5f", lat, lng)
	if r, ok := reverseCache.Get(key); ok {
		r.Lat, r.Lng = lat, lng
		return &r, nil
	}
	r, err := photonReverse(ctx, lat, lng)
	if err != nil {
		fallback, ferr := nominatimReverse(ctx, lat, lng)
		if ferr != nil {
			return nil, errors.Join(err, ferr)
		}
		r = fallback
	}
	reverseCache.Put(key, *r)
	r.Lat, r.Lng = lat, lng
	return r, nil
}

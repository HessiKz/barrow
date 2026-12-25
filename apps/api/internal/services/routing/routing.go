// Package routing finds walking routes. Valhalla is primary and OSRM is the
// fallback: two different engines, so one bug or outage does not take out both.
package routing

import (
	"context"
	"errors"
	"fmt"
	"log"
	"math"
	"time"

	"github.com/barrow/api/internal/services/maps/upstream"
)

// RouteResult is a validated walking route. Coords are [lat, lng] pairs.
type RouteResult struct {
	DistanceMeters int         `json:"distanceMeters"`
	DurationSec    int         `json:"durationSec"`
	Coords         [][]float64 `json:"coords"`
	Provider       string      `json:"provider"`
}

// Both are FOSSGIS public servers, whose policy is about one request a second.
var (
	Valhalla = upstream.New(upstream.Config{
		Name: "valhalla", Env: "MAPS_VALHALLA_URL", BaseURL: "https://valhalla1.openstreetmap.de",
		Timeout: 5 * time.Second, Interval: time.Second, Burst: 5,
	})
	OSRM = upstream.New(upstream.Config{
		Name: "osrm", Env: "MAPS_OSRM_URL", BaseURL: "https://routing.openstreetmap.de/routed-foot",
		Timeout: 6 * time.Second, Interval: time.Second, Burst: 5,
	})
)

var cache = upstream.NewCache[*RouteResult](5*time.Minute, 500)

type engine struct {
	p     *upstream.Provider
	fetch func(ctx context.Context, p *upstream.Provider, from, to point, force bool) (*RouteResult, error)
}

type point struct{ lat, lng float64 }

func (p point) valid() bool {
	return !math.IsNaN(p.lat) && !math.IsNaN(p.lng) &&
		math.Abs(p.lat) <= 90 && math.Abs(p.lng) <= 180
}

// ResetForTest clears cached routes and breaker state.
func ResetForTest() {
	cache.Clear()
	Valhalla.Reset()
	OSRM.Reset()
}

// GetWalkingRoute asks Valhalla, then OSRM.
func GetWalkingRoute(originLat, originLng, destLat, destLng float64) (*RouteResult, error) {
	from, to := point{originLat, originLng}, point{destLat, destLng}
	if !from.valid() || !to.valid() {
		return nil, errors.New("invalid coordinates")
	}
	key := fmt.Sprintf("%.5f,%.5f;%.5f,%.5f", from.lat, from.lng, to.lat, to.lng)
	if r, ok := cache.Get(key); ok {
		return r.clone(), nil
	}

	ctx, cancel := context.WithTimeout(context.Background(), 12*time.Second)
	defer cancel()

	engines := []engine{{Valhalla, fetchValhalla}, {OSRM, fetchOSRM}}
	var errs []error
	// Second pass: if both breakers were open for flakiness, trying beats
	// refusing the order. A provider that refused us is still left alone.
	for _, force := range []bool{false, true} {
		attempted := false
		for _, e := range engines {
			if force && e.p.Refused() {
				continue
			}
			route, err := e.fetch(ctx, e.p, from, to, force)
			if errors.Is(err, upstream.ErrCoolingDown) {
				errs = append(errs, fmt.Errorf("%s: %w", e.p.Name, err))
				continue
			}
			attempted = true
			if err == nil {
				route.Provider = e.p.Name
				cache.Put(key, route)
				return route.clone(), nil
			}
			log.Printf("maps: walking route: %v", err)
			errs = append(errs, err)
		}
		if attempted {
			break
		}
	}
	return nil, fmt.Errorf("no walking route: %w", errors.Join(errs...))
}

func (r *RouteResult) clone() *RouteResult {
	c := *r
	c.Coords = append([][]float64(nil), r.Coords...)
	return &c
}

func haversine(a, b point) float64 {
	const r = 6371000
	rad := func(d float64) float64 { return d * math.Pi / 180 }
	dLat, dLng := rad(b.lat-a.lat), rad(b.lng-a.lng)
	h := math.Pow(math.Sin(dLat/2), 2) + math.Cos(rad(a.lat))*math.Cos(rad(b.lat))*math.Pow(math.Sin(dLng/2), 2)
	return 2 * r * math.Asin(math.Sqrt(h))
}

// validate rejects answers that would misprice an order or draw a wrong line.
func validate(r *RouteResult, from, to point) error {
	// Ends snap to the nearest walkable way, which can be far inside compounds.
	const snap = 1000.0
	straight := haversine(from, to)
	if len(r.Coords) < 2 {
		return errors.New("route has no geometry")
	}
	for _, c := range r.Coords {
		if len(c) != 2 || !(point{c[0], c[1]}).valid() {
			return errors.New("route has invalid coordinates")
		}
	}
	first, last := r.Coords[0], r.Coords[len(r.Coords)-1]
	if haversine(from, point{first[0], first[1]}) > snap || haversine(to, point{last[0], last[1]}) > snap {
		return errors.New("route does not connect the requested points")
	}
	d := float64(r.DistanceMeters)
	if d < 0 || d < straight-2*snap || d > straight*8+3000 || (d == 0 && straight > 50) {
		return fmt.Errorf("implausible distance %.0fm for %.0fm apart", d, straight)
	}
	if r.DurationSec < 0 || (r.DurationSec == 0 && d > 50) {
		return errors.New("implausible duration")
	}
	return nil
}

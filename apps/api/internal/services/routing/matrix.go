package routing

import (
	"context"
	"encoding/json"
	"errors"
	"fmt"
	"math"
	"net/url"
	"sync"
	"time"

	"github.com/barrow/api/internal/dispatch"
	"github.com/barrow/api/internal/services/maps/upstream"
)

const matrixMax = 5

var (
	matrixInterval = 5 * time.Second
	matrixTimeout  = 1500 * time.Millisecond
	// A failed or refused matrix pauses only the matrix: the breaker belongs to
	// the routes that customers' price quotes depend on.
	matrixBackoff = time.Minute
	matrixRefused = 5 * time.Minute

	matrixCache = upstream.NewCache[dispatch.Leg](10*time.Minute, 4000)
	matrixMu    sync.Mutex
	matrixNext  time.Time
)

// ErrMatrixLimited means the one call per 5 s was already used.
var ErrMatrixLimited = errors.New("matrix call limit")

// PickupMatrix returns the road leg from each of at most 5 couriers to one
// pickup, in the same order. A leg with an empty Source has no road answer and
// the caller uses dispatch.Estimate; err says why some are missing.
func PickupMatrix(ctx context.Context, tier string, couriers []dispatch.Point, pickup dispatch.Point) ([]dispatch.Leg, error) {
	legs := make([]dispatch.Leg, len(couriers))
	if len(couriers) > matrixMax {
		return legs, fmt.Errorf("matrix takes at most %d couriers", matrixMax)
	}
	if !validPoint(pickup) {
		return legs, errors.New("invalid coordinates")
	}
	var missing []int
	keys := make([]string, len(couriers))
	for i, c := range couriers {
		if !validPoint(c) {
			continue
		}
		// Cells of about 100 m.
		keys[i] = fmt.Sprintf("%s;%.3f,%.3f;%.3f,%.3f", tier, c.Lat, c.Lng, pickup.Lat, pickup.Lng)
		if l, ok := matrixCache.Get(keys[i]); ok {
			legs[i] = l
		} else {
			missing = append(missing, i)
		}
	}
	if len(missing) == 0 {
		return legs, nil
	}
	if !takeMatrixSlot() {
		return legs, ErrMatrixLimited
	}
	sources := make([]dispatch.Point, len(missing))
	for k, i := range missing {
		sources[k] = couriers[i]
	}
	got, err := fetchMatrix(ctx, tier, sources, pickup)
	if err != nil {
		var se *upstream.StatusError
		switch {
		case errors.Is(err, upstream.ErrBusy), errors.Is(err, upstream.ErrCoolingDown):
		case errors.As(err, &se) && (se.Status == 401 || se.Status == 403 || se.Status == 429):
			delayMatrix(matrixRefused)
		default:
			delayMatrix(matrixBackoff)
		}
		return legs, fmt.Errorf("road matrix: %w", err)
	}
	for k, i := range missing {
		if got[k].Source != "" {
			legs[i] = got[k]
			matrixCache.Put(keys[i], got[k])
		}
	}
	return legs, nil
}

func validPoint(p dispatch.Point) bool { return point{p.Lat, p.Lng}.valid() }

func takeMatrixSlot() bool {
	matrixMu.Lock()
	defer matrixMu.Unlock()
	now := time.Now()
	if now.Before(matrixNext) {
		return false
	}
	matrixNext = now.Add(matrixInterval)
	return true
}

func delayMatrix(d time.Duration) {
	matrixMu.Lock()
	defer matrixMu.Unlock()
	if t := time.Now().Add(d); t.After(matrixNext) {
		matrixNext = t
	}
}

// matrixRequest holds coordinates, the kind of travel and its speed, nothing
// about any person. The speed is the estimate's, so road and estimate compare.
func matrixRequest(tier string, sources []dispatch.Point, target dispatch.Point) string {
	loc := func(p dispatch.Point) map[string]float64 {
		round := func(v float64) float64 { return math.Round(v*1e5) / 1e5 }
		return map[string]float64{"lat": round(p.Lat), "lon": round(p.Lng)}
	}
	from := make([]map[string]float64, len(sources))
	for i, s := range sources {
		from[i] = loc(s)
	}
	costing, option := "pedestrian", "walking_speed"
	if tier == "two_wheel" {
		costing, option = "bicycle", "cycling_speed"
	}
	q, _ := json.Marshal(map[string]any{
		"sources":         from,
		"targets":         []map[string]float64{loc(target)},
		"costing":         costing,
		"costing_options": map[string]any{costing: map[string]float64{option: dispatch.SpeedKMH(tier)}},
		"units":           "kilometers",
	})
	return "/sources_to_targets?json=" + url.QueryEscape(string(q))
}

func fetchMatrix(ctx context.Context, tier string, sources []dispatch.Point, target dispatch.Point) ([]dispatch.Leg, error) {
	ctx, cancel := context.WithTimeout(ctx, matrixTimeout)
	defer cancel()
	var out []dispatch.Leg
	err := Valhalla.DoAside(ctx, matrixRequest(tier, sources, target), func(status int, body []byte) (err error) {
		out, err = parseMatrix(status, body, sources, target)
		return err
	})
	if err != nil {
		return nil, err
	}
	return out, nil
}

func parseMatrix(status int, body []byte, sources []dispatch.Point, target dispatch.Point) ([]dispatch.Leg, error) {
	var res struct {
		Units string `json:"units"`
		Rows  [][]*struct {
			Distance *float64 `json:"distance"`
			Time     *float64 `json:"time"`
			From     *int     `json:"from_index"`
			To       *int     `json:"to_index"`
		} `json:"sources_to_targets"`
	}
	if err := json.Unmarshal(body, &res); err != nil {
		return nil, fmt.Errorf("malformed answer: %w", err)
	}
	if status != 200 || len(res.Rows) != len(sources) || (res.Units != "" && res.Units != "kilometers" && res.Units != "km") {
		return nil, fmt.Errorf("unexpected answer: status %d, %d rows for %d sources", status, len(res.Rows), len(sources))
	}
	legs := make([]dispatch.Leg, len(sources))
	for i, row := range res.Rows {
		if len(row) != 1 {
			return nil, errors.New("unexpected answer: wrong row length")
		}
		c := row[0]
		if c == nil {
			continue
		}
		if (c.From != nil && *c.From != i) || (c.To != nil && *c.To != 0) {
			return nil, errors.New("unexpected answer: wrong indexes")
		}
		if c.Distance == nil || c.Time == nil {
			continue // no path
		}
		d, sec := *c.Distance*1000, *c.Time
		straight := dispatch.Meters(sources[i], target)
		// The same bounds as a route: ends snap up to 1 km away.
		if d < 0 || d < straight-2000 || d > straight*8+3000 || (d == 0 && straight > 50) ||
			sec < 0 || (sec == 0 && d > 50) || sec > d*3+600 {
			continue
		}
		legs[i] = dispatch.Leg{Seconds: sec, Meters: int(math.Round(d)), Source: "road"}
	}
	return legs, nil
}

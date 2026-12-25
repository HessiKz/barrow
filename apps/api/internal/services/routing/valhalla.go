package routing

import (
	"context"
	"encoding/json"
	"errors"
	"fmt"
	"math"
	"net/url"

	"github.com/barrow/api/internal/services/maps/upstream"
)

func fetchValhalla(ctx context.Context, p *upstream.Provider, from, to point, force bool) (*RouteResult, error) {
	q, _ := json.Marshal(map[string]any{
		"locations": []map[string]float64{
			{"lat": from.lat, "lon": from.lng},
			{"lat": to.lat, "lon": to.lng},
		},
		"costing":         "pedestrian",
		"units":           "kilometers",
		"directions_type": "none",
	})
	var out *RouteResult
	err := p.Do(ctx, "/route?json="+url.QueryEscape(string(q)), force, func(status int, body []byte) error {
		var res struct {
			ErrorCode int `json:"error_code"`
			Trip      struct {
				Summary struct {
					Length float64 `json:"length"`
					Time   float64 `json:"time"`
				} `json:"summary"`
				Legs []struct {
					Shape string `json:"shape"`
				} `json:"legs"`
			} `json:"trip"`
		}
		if err := json.Unmarshal(body, &res); err != nil {
			return err
		}
		// 171: no road near a point; 442: no path between them.
		if res.ErrorCode == 171 || res.ErrorCode == 442 {
			return upstream.ErrNoResult
		}
		if status != 200 || len(res.Trip.Legs) == 0 {
			return fmt.Errorf("status %d, error code %d", status, res.ErrorCode)
		}
		r := &RouteResult{
			DistanceMeters: int(math.Round(res.Trip.Summary.Length * 1000)),
			DurationSec:    int(math.Round(res.Trip.Summary.Time)),
		}
		for _, leg := range res.Trip.Legs {
			coords, err := decodePolyline(leg.Shape, 6)
			if err != nil {
				return err
			}
			r.Coords = append(r.Coords, coords...)
		}
		if err := validate(r, from, to); err != nil {
			return err
		}
		out = r
		return nil
	})
	return out, err
}

var errPolyline = errors.New("malformed polyline")

// decodePolyline decodes Google's encoded polyline format into [lat, lng]
// pairs. Valhalla uses precision 6.
func decodePolyline(s string, precision int) ([][]float64, error) {
	factor := math.Pow10(precision)
	var coords [][]float64
	var acc [2]int64
	for i := 0; i < len(s); {
		for axis := range acc {
			var result int64
			for shift := 0; ; shift += 5 {
				if i >= len(s) || shift > 40 {
					return nil, errPolyline
				}
				b := int64(s[i]) - 63
				i++
				if b < 0 {
					return nil, errPolyline
				}
				result |= (b & 0x1f) << shift
				if b < 0x20 {
					break
				}
			}
			if result&1 == 1 {
				acc[axis] += ^(result >> 1)
			} else {
				acc[axis] += result >> 1
			}
		}
		coords = append(coords, []float64{float64(acc[0]) / factor, float64(acc[1]) / factor})
	}
	return coords, nil
}

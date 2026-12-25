package routing

import (
	"context"
	"encoding/json"
	"fmt"
	"math"

	"github.com/barrow/api/internal/services/maps/upstream"
)

func fetchOSRM(ctx context.Context, p *upstream.Provider, from, to point, force bool) (*RouteResult, error) {
	// OSRM takes lng,lat.
	path := fmt.Sprintf("/route/v1/walking/%.6f,%.6f;%.6f,%.6f?geometries=geojson&overview=full",
		from.lng, from.lat, to.lng, to.lat)
	var out *RouteResult
	err := p.Do(ctx, path, force, func(status int, body []byte) error {
		var res struct {
			Code   string `json:"code"`
			Routes []struct {
				Distance float64 `json:"distance"`
				Duration float64 `json:"duration"`
				Geometry struct {
					Coordinates [][]float64 `json:"coordinates"`
				} `json:"geometry"`
			} `json:"routes"`
		}
		if err := json.Unmarshal(body, &res); err != nil {
			return err
		}
		if res.Code == "NoRoute" || res.Code == "NoSegment" {
			return upstream.ErrNoResult
		}
		if res.Code != "Ok" || len(res.Routes) == 0 {
			return fmt.Errorf("status %d, code %q", status, res.Code)
		}
		route := res.Routes[0]
		r := &RouteResult{
			DistanceMeters: int(math.Round(route.Distance)),
			DurationSec:    int(math.Round(route.Duration)),
		}
		for _, c := range route.Geometry.Coordinates {
			if len(c) < 2 {
				return fmt.Errorf("short coordinate")
			}
			r.Coords = append(r.Coords, []float64{c[1], c[0]})
		}
		if err := validate(r, from, to); err != nil {
			return err
		}
		out = r
		return nil
	})
	return out, err
}

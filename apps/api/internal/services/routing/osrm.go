package routing

import (
	"encoding/json"
	"fmt"
	"io"
	"net/http"
	"net/url"
)

type RouteResult struct {
	DistanceMeters int           `json:"distanceMeters"`
	DurationSec    int           `json:"durationSec"`
	Coords         [][]float64   `json:"coords"`
}

type osrmResponse struct {
	Code   string `json:"code"`
	Routes []struct {
		Distance float64 `json:"distance"`
		Duration float64 `json:"duration"`
		Geometry struct {
			Coordinates [][]float64 `json:"coordinates"`
		} `json:"geometry"`
	} `json:"routes"`
}

func GetWalkingRoute(originLat, originLng, destLat, destLng float64) (*RouteResult, error) {
	baseURL := "https://routing.openstreetmap.de/routed-foot/route/v1/walking/"
	// OSRM uses lng,lat format
	origin := fmt.Sprintf("%f,%f", originLng, originLat)
	dest := fmt.Sprintf("%f,%f", destLng, destLat)
	path := baseURL + origin + ";" + dest

	params := url.Values{}
	params.Set("geometries", "geojson")
	params.Set("overview", "full")
	urlStr := path + "?" + params.Encode()

	req, err := http.NewRequest("GET", urlStr, nil)
	if err != nil {
		return nil, fmt.Errorf("osrm request: %w", err)
	}
	req.Header.Set("Accept", "application/json")

	resp, err := http.DefaultClient.Do(req)
	if err != nil {
		return nil, fmt.Errorf("osrm request: %w", err)
	}
	defer resp.Body.Close()

	body, err := io.ReadAll(resp.Body)
	if err != nil {
		return nil, fmt.Errorf("osrm read: %w", err)
	}

	var osrmResp osrmResponse
	if err := json.Unmarshal(body, &osrmResp); err != nil {
		return nil, fmt.Errorf("osrm parse: %w", err)
	}

	if osrmResp.Code != "Ok" || len(osrmResp.Routes) == 0 {
		return nil, fmt.Errorf("osrm no route")
	}

	route := osrmResp.Routes[0]
	result := &RouteResult{
		DistanceMeters: int(route.Distance),
		DurationSec:    int(route.Duration),
	}

	// Convert [lng, lat] to [lat, lng]
	for _, c := range route.Geometry.Coordinates {
		if len(c) >= 2 {
			result.Coords = append(result.Coords, []float64{c[1], c[0]})
		}
	}

	return result, nil
}

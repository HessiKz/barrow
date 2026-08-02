package maps

import (
	"encoding/json"
	"fmt"
	"io"
	"net/http"
	"net/url"
	"os"
)

type SearchResult struct {
	Label   string  `json:"label"`
	Address string  `json:"address"`
	Lat     float64 `json:"lat"`
	Lng     float64 `json:"lng"`
}

type DirectionResult struct {
	DistanceMeters int      `json:"distanceMeters"`
	DurationSec    int      `json:"durationSec"`
	Coords         [][]float64 `json:"coords"`
}

type neshanDistance struct {
	Value float64 `json:"value"`
}

type neshanDuration struct {
	Value float64 `json:"value"`
}

func neshanGet(path string, params map[string]string) ([]byte, error) {
	key := os.Getenv("NESHAN_API_KEY")
	if key == "" {
		key = os.Getenv("NEXT_PUBLIC_NESHAN_API_KEY")
	}
	if key == "" {
		return nil, fmt.Errorf("NESHAN_API_KEY not set")
	}

	u, _ := url.Parse("https://api.neshan.org" + path)
	q := u.Query()
	for k, v := range params {
		q.Set(k, v)
	}
	u.RawQuery = q.Encode()

	req, _ := http.NewRequest("GET", u.String(), nil)
	req.Header.Set("Api-Key", key)
	req.Header.Set("Accept", "application/json")

	resp, err := http.DefaultClient.Do(req)
	if err != nil {
		return nil, fmt.Errorf("neshan request: %w", err)
	}
	defer resp.Body.Close()

	body, err := io.ReadAll(resp.Body)
	if err != nil {
		return nil, fmt.Errorf("neshan read: %w", err)
	}
	if resp.StatusCode >= 300 {
		return nil, fmt.Errorf("neshan %d: %s", resp.StatusCode, string(body))
	}
	return body, nil
}

func SearchAddress(query string) ([]SearchResult, error) {
	body, err := neshanGet("/v2/search", map[string]string{
		"term":   query,
		"lat":    "35.6892",
		"lng":    "51.3890",
	})
	if err != nil {
		return nil, err
	}

	var res struct {
		Items []struct {
			Title   string  `json:"title"`
			Address string  `json:"address"`
			Lat     float64 `json:"lat"`
			Lng     float64 `json:"lng"`
		} `json:"items"`
	}
	if err := json.Unmarshal(body, &res); err != nil {
		return nil, fmt.Errorf("neshan parse: %w", err)
	}

	var results []SearchResult
	for _, item := range res.Items {
		results = append(results, SearchResult{
			Label:   item.Title,
			Address: item.Address,
			Lat:     item.Lat,
			Lng:     item.Lng,
		})
	}
	return results, nil
}

func GetWalkingRoute(originLat, originLng, destLat, destLng float64) (*DirectionResult, error) {
	origin := fmt.Sprintf("%f,%f", originLat, originLng)
	dest := fmt.Sprintf("%f,%f", destLat, destLng)

	body, err := neshanGet("/v2/direction", map[string]string{
		"origin":      origin,
		"destination": dest,
		"type":        "foot",
	})
	if err != nil {
		return nil, err
	}

	type polylinePoint struct {
		Lat float64 `json:"lat"`
		Lng float64 `json:"lng"`
	}

	var res struct {
		Routes []struct {
			OverviewPolyline struct {
				Points string `json:"points"`
			} `json:"overview_polyline"`
			Legs []struct {
				Distance neshanDistance `json:"distance"`
				Duration neshanDuration `json:"duration"`
			} `json:"legs"`
		} `json:"routes"`
	}
	if err := json.Unmarshal(body, &res); err != nil {
		return nil, fmt.Errorf("neshan parse: %w", err)
	}

	if len(res.Routes) == 0 || len(res.Routes[0].Legs) == 0 {
		return nil, fmt.Errorf("no route found")
	}

	leg := res.Routes[0].Legs[0]
	result := &DirectionResult{
		DistanceMeters: int(leg.Distance.Value),
		DurationSec:    int(leg.Duration.Value),
	}

	if res.Routes[0].OverviewPolyline.Points != "" {
		result.Coords = decodePolyline(res.Routes[0].OverviewPolyline.Points)
	}

	return result, nil
}

func decodePolyline(encoded string) [][]float64 {
	var coords [][]float64
	index := 0
	lat := 0
	lng := 0

	for index < len(encoded) {
		var b, shift, result int
		for {
			b = int(encoded[index]) - 63
			index++
			result |= (b & 0x1f) << shift
			shift += 5
			if b < 0x20 {
				break
			}
		}
		dlat := 0
		if result&1 == 1 {
			dlat = ^(result >> 1)
		} else {
			dlat = result >> 1
		}
		lat += dlat

		shift = 0
		result = 0
		for {
			b = int(encoded[index]) - 63
			index++
			result |= (b & 0x1f) << shift
			shift += 5
			if b < 0x20 {
				break
			}
		}
		dlng := 0
		if result&1 == 1 {
			dlng = ^(result >> 1)
		} else {
			dlng = result >> 1
		}
		lng += dlng

		coords = append(coords, []float64{float64(lat) / 1e5, float64(lng) / 1e5})
	}
	return coords
}

func ReverseGeocode(lat, lng float64) (*SearchResult, error) {
	body, err := neshanGet("/v1/reverse", map[string]string{
		"lat": fmt.Sprintf("%f", lat),
		"lng": fmt.Sprintf("%f", lng),
	})
	if err != nil {
		return nil, err
	}

	var res struct {
		Title   string  `json:"title"`
		Address string  `json:"address"`
		Nearest []struct {
			Title string `json:"title"`
		} `json:"nearest"`
	}
	if err := json.Unmarshal(body, &res); err != nil {
		return nil, fmt.Errorf("neshan parse: %w", err)
	}

	return &SearchResult{
		Label:   res.Title,
		Address: res.Address,
		Lat:     lat,
		Lng:     lng,
	}, nil
}

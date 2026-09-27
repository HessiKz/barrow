package maps

import (
	"encoding/json"
	"fmt"
	"io"
	"net/http"
	"net/url"
	"strings"
	"time"
)

// Photon (OSM) backs search/reverse whenever the Neshan key is not enabled
// for those services, so the address picker never silently returns nothing.
var photonClient = &http.Client{Timeout: 6 * time.Second}

type photonFeature struct {
	Properties struct {
		Name        string `json:"name"`
		Street      string `json:"street"`
		HouseNumber string `json:"housenumber"`
		District    string `json:"district"`
		City        string `json:"city"`
		State       string `json:"state"`
		CountryCode string `json:"countrycode"`
	} `json:"properties"`
	Geometry struct {
		Coordinates []float64 `json:"coordinates"`
	} `json:"geometry"`
}

func photonGet(path string, params url.Values) ([]photonFeature, error) {
	req, err := http.NewRequest("GET", "https://photon.komoot.io"+path+"?"+params.Encode(), nil)
	if err != nil {
		return nil, fmt.Errorf("photon request: %w", err)
	}
	req.Header.Set("User-Agent", "barrow-api/1.0 (+https://ai-barrow.ir)")
	req.Header.Set("Accept", "application/json")
	resp, err := photonClient.Do(req)
	if err != nil {
		return nil, fmt.Errorf("photon request: %w", err)
	}
	defer resp.Body.Close()
	body, err := io.ReadAll(resp.Body)
	if err != nil {
		return nil, fmt.Errorf("photon read: %w", err)
	}
	if resp.StatusCode >= 300 {
		return nil, fmt.Errorf("photon %d", resp.StatusCode)
	}
	var res struct {
		Features []photonFeature `json:"features"`
	}
	if err := json.Unmarshal(body, &res); err != nil {
		return nil, fmt.Errorf("photon parse: %w", err)
	}
	return res.Features, nil
}

func joinNonEmpty(parts ...string) string {
	out := make([]string, 0, len(parts))
	seen := map[string]bool{}
	for _, p := range parts {
		p = strings.TrimSpace(p)
		if p == "" || seen[p] {
			continue
		}
		seen[p] = true
		out = append(out, p)
	}
	return strings.Join(out, "، ")
}

func photonToResult(f photonFeature) (SearchResult, bool) {
	if len(f.Geometry.Coordinates) < 2 {
		return SearchResult{}, false
	}
	p := f.Properties
	street := p.Street
	if street != "" && p.HouseNumber != "" {
		street += " " + p.HouseNumber
	}
	label := p.Name
	if label == "" {
		label = street
	}
	if label == "" {
		label = joinNonEmpty(p.District, p.City)
	}
	if label == "" {
		return SearchResult{}, false
	}
	address := joinNonEmpty(street, p.District, p.City)
	if address == label {
		address = joinNonEmpty(p.District, p.City, p.State)
	}
	return SearchResult{
		Label:   label,
		Address: address,
		Lat:     f.Geometry.Coordinates[1],
		Lng:     f.Geometry.Coordinates[0],
	}, true
}

func photonSearch(query string, lat, lng float64) ([]SearchResult, error) {
	params := url.Values{}
	params.Set("q", query)
	params.Set("limit", "12")
	params.Set("lat", fmt.Sprintf("%f", lat))
	params.Set("lon", fmt.Sprintf("%f", lng))
	params.Set("location_bias_scale", "0.4")
	// Iran bounding box keeps homonyms abroad out of the list.
	params.Set("bbox", "44.0,25.0,63.4,39.8")
	features, err := photonGet("/api/", params)
	if err != nil {
		return nil, err
	}
	results := make([]SearchResult, 0, len(features))
	seen := map[string]bool{}
	for _, f := range features {
		if f.Properties.CountryCode != "" && !strings.EqualFold(f.Properties.CountryCode, "IR") {
			continue
		}
		r, ok := photonToResult(f)
		if !ok {
			continue
		}
		key := r.Label + "|" + r.Address
		if seen[key] {
			continue
		}
		seen[key] = true
		results = append(results, r)
		if len(results) == 8 {
			break
		}
	}
	return results, nil
}

func photonReverse(lat, lng float64) (*SearchResult, error) {
	params := url.Values{}
	params.Set("lat", fmt.Sprintf("%f", lat))
	params.Set("lon", fmt.Sprintf("%f", lng))
	params.Set("limit", "1")
	features, err := photonGet("/reverse", params)
	if err != nil {
		return nil, err
	}
	if len(features) == 0 {
		return nil, fmt.Errorf("no address found")
	}
	r, ok := photonToResult(features[0])
	if !ok {
		return nil, fmt.Errorf("no address found")
	}
	r.Lat, r.Lng = lat, lng
	return &r, nil
}

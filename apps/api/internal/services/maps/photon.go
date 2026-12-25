package maps

import (
	"context"
	"encoding/json"
	"fmt"
	"net/url"
	"strings"

	"github.com/barrow/api/internal/services/maps/upstream"
)

type photonFeature struct {
	Properties struct {
		Name        string `json:"name"`
		Street      string `json:"street"`
		HouseNumber string `json:"housenumber"`
		Locality    string `json:"locality"`
		District    string `json:"district"`
		City        string `json:"city"`
		State       string `json:"state"`
		CountryCode string `json:"countrycode"`
		OSMKey      string `json:"osm_key"`
		OSMValue    string `json:"osm_value"`
		OSMType     string `json:"osm_type"`
		Type        string `json:"type"`
	} `json:"properties"`
	Geometry struct {
		Coordinates []float64 `json:"coordinates"`
	} `json:"geometry"`
}

func photonGet(ctx context.Context, path string, params url.Values) ([]photonFeature, error) {
	var features []photonFeature
	err := photon.Do(ctx, path+"?"+params.Encode(), false, func(status int, body []byte) error {
		if status != 200 {
			return fmt.Errorf("status %d", status)
		}
		var res struct {
			Features *[]photonFeature `json:"features"`
		}
		if err := json.Unmarshal(body, &res); err != nil {
			return err
		}
		if res.Features == nil {
			return fmt.Errorf("no features field")
		}
		features = *res.Features
		return nil
	})
	return features, err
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
	a := f.addr()
	label := fa(f.Properties.Name)
	switch {
	case label != "":
	case a.street != "":
		label = a.street
		if a.house != "" {
			label += " " + a.house
		}
		a.street = ""
	default:
		label, a = joinNonEmpty(a.district, a.city), addr{state: a.state}
	}
	if label == "" {
		return SearchResult{}, false
	}
	return SearchResult{
		Label:   label,
		Address: a.full(label),
		Lat:     f.Geometry.Coordinates[1],
		Lng:     f.Geometry.Coordinates[0],
	}, true
}

func photonSearch(ctx context.Context, query string, lat, lng float64) ([]SearchResult, error) {
	params := url.Values{}
	params.Set("q", query)
	params.Set("limit", "12")
	params.Set("lat", fmt.Sprintf("%f", lat))
	params.Set("lon", fmt.Sprintf("%f", lng))
	params.Set("location_bias_scale", "0.4")
	// Iran bounding box keeps homonyms abroad out of the list.
	params.Set("bbox", "44.0,25.0,63.4,39.8")
	features, err := photonGet(ctx, "/api/", params)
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

func photonReverse(ctx context.Context, lat, lng float64) (*SearchResult, error) {
	params := url.Values{}
	params.Set("lat", fmt.Sprintf("%f", lat))
	params.Set("lon", fmt.Sprintf("%f", lng))
	params.Set("limit", "15")
	params.Set("radius", fmt.Sprint(mainRadius/1000))
	features, err := photonGet(ctx, "/reverse", params)
	if err != nil {
		return nil, err
	}
	if len(features) == 0 {
		return nil, fmt.Errorf("photon: %w", upstream.ErrNoResult)
	}
	r, ok := streetLevel(features, lat, lng)
	if !ok {
		return nil, fmt.Errorf("photon: %w", upstream.ErrNoResult)
	}
	r.Lat, r.Lng = lat, lng
	return &r, nil
}

// streetLevel names a map point by its street and plaque and spells out the
// address around it. Photon lists features nearest first; for a street, whose
// distance cannot be measured, that order is all there is to go by.
func streetLevel(features []photonFeature, lat, lng float64) (SearchResult, bool) {
	// within keeps what is listed before the first feature measured beyond r.
	within := func(r float64) []photonFeature {
		for i, f := range features {
			if d, ok := f.distance(lat, lng); ok && d > r {
				return features[:i]
			}
		}
		return features
	}
	near := within(nearRadius)
	var a addr
	for _, f := range features {
		b := f.addr()
		a.city = firstNonEmpty(a.city, b.city)
		a.state = firstNonEmpty(a.state, b.state)
		a.district = firstNonEmpty(a.district, b.district)
		a.neighbourhood = firstNonEmpty(a.neighbourhood, b.neighbourhood)
	}
	class := ""
	for _, f := range near {
		if name := f.road(); name != "" {
			a.street, class = name, f.Properties.OSMValue
			break
		}
		if s := streetPart(f.Properties.Street); s != "" {
			a.street = s
			break
		}
	}
	if a.street == "" {
		for i, f := range features {
			name := part(f.Properties.Name)
			if name == "" {
				continue
			}
			label := name
			if i >= len(near) {
				label = "نزدیک " + name
			}
			return SearchResult{Label: label, Address: a.full(name)}, true
		}
		return a.area()
	}
	for i := 0; class == "" && i < len(features); i++ {
		if features[i].road() == a.street {
			class = features[i].Properties.OSMValue
		}
	}
	if small(a.street, class) {
		for _, f := range within(mainRadius) {
			if name := f.road(); name != "" && name != a.street && mainRoads[f.Properties.OSMValue] {
				a.main = name
				break
			}
		}
	}
	for _, f := range near {
		if d, ok := f.distance(lat, lng); ok && d <= plaqueRadius && streetPart(f.Properties.Street) == a.street {
			if a.house = houseNumber(f.Properties.HouseNumber); a.house != "" {
				break
			}
		}
	}
	return SearchResult{Label: a.streetLabel(), Address: a.full("")}, true
}

// distance is how far a house or another node is from lat,lng. A street or an
// area has only its centre point, which says nothing about that.
func (f photonFeature) distance(lat, lng float64) (float64, bool) {
	p, c := f.Properties, f.Geometry.Coordinates
	if len(c) < 2 || (p.OSMType != "N" && p.Type != "house") {
		return 0, false
	}
	return haversine(lat, lng, c[1], c[0]), true
}

// road is the name of a street feature, "" for anything else.
func (f photonFeature) road() string {
	p := f.Properties
	if p.OSMKey != "highway" || (!smallRoads[p.OSMValue] && !mainRoads[p.OSMValue]) {
		return ""
	}
	return streetPart(p.Name)
}

func (f photonFeature) addr() addr {
	p := f.Properties
	return addr{
		city:          cityPart(p.City),
		state:         part(p.State),
		district:      part(p.District),
		neighbourhood: part(p.Locality),
		street:        streetPart(p.Street),
		house:         houseNumber(p.HouseNumber),
	}
}

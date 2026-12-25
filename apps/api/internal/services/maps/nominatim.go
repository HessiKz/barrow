package maps

import (
	"context"
	"encoding/json"
	"fmt"
	"net/url"
	"strconv"

	"github.com/barrow/api/internal/services/maps/upstream"
)

type nominatimPlace struct {
	Error   string `json:"error"`
	Lat     string `json:"lat"`
	Lon     string `json:"lon"`
	Name    string `json:"name"`
	OSMType string `json:"osm_type"`
	Address struct {
		HouseNumber   string `json:"house_number"`
		Road          string `json:"road"`
		Neighbourhood string `json:"neighbourhood"`
		Suburb        string `json:"suburb"`
		City          string `json:"city"`
		Town          string `json:"town"`
		Village       string `json:"village"`
		State         string `json:"state"`
	} `json:"address"`
}

func firstNonEmpty(values ...string) string {
	for _, v := range values {
		if v != "" {
			return v
		}
	}
	return ""
}

func (n nominatimPlace) result() (SearchResult, bool) {
	lat, errLat := strconv.ParseFloat(n.Lat, 64)
	lng, errLng := strconv.ParseFloat(n.Lon, 64)
	a := n.addr()
	label := fa(n.Name)
	switch {
	case label != "":
	case a.street != "":
		label, a.street = a.street, ""
	default:
		label, a = joinNonEmpty(firstNonEmpty(a.neighbourhood, a.district), firstNonEmpty(a.city, a.town)), addr{state: a.state}
	}
	if errLat != nil || errLng != nil || label == "" {
		return SearchResult{}, false
	}
	return SearchResult{Label: label, Address: a.full(label), Lat: lat, Lng: lng}, true
}

// reverse names the point lat,lng after the object Nominatim found for it.
func (n nominatimPlace) reverse(lat, lng float64) (SearchResult, bool) {
	plat, errLat := strconv.ParseFloat(n.Lat, 64)
	plng, errLng := strconv.ParseFloat(n.Lon, 64)
	if errLat != nil || errLng != nil {
		return SearchResult{}, false
	}
	a, name := n.addr(), part(n.Name)
	// Only a node or a house stands where its point is; a street counts as near.
	d := 0.0
	if n.OSMType == "node" || n.Address.HouseNumber != "" {
		d = haversine(lat, lng, plat, plng)
	}
	if d > plaqueRadius {
		a.house = ""
	}
	switch {
	case d > nearRadius && name != "":
		a.street = ""
		return SearchResult{Label: "نزدیک " + name, Address: a.full(name)}, true
	case d > nearRadius:
		return a.area()
	case a.street != "":
		return SearchResult{Label: a.streetLabel(), Address: a.full("")}, true
	case name != "":
		return SearchResult{Label: name, Address: a.full(name)}, true
	}
	return a.area()
}

func (n nominatimPlace) addr() addr {
	a := n.Address
	return addr{
		city:          cityPart(a.City),
		state:         part(a.State),
		town:          part(firstNonEmpty(a.Town, a.Village)),
		district:      part(a.Suburb),
		neighbourhood: part(a.Neighbourhood),
		street:        streetPart(a.Road),
		house:         houseNumber(a.HouseNumber),
	}
}

func nominatimGet(ctx context.Context, path string, params url.Values, into any) error {
	params.Set("format", "jsonv2")
	params.Set("addressdetails", "1")
	params.Set("accept-language", "fa")
	return nominatim.Do(ctx, path+"?"+params.Encode(), false, func(status int, body []byte) error {
		if status != 200 {
			return fmt.Errorf("status %d", status)
		}
		return json.Unmarshal(body, into)
	})
}

func nominatimSearch(ctx context.Context, query string, lat, lng float64) ([]SearchResult, error) {
	params := url.Values{}
	params.Set("q", query)
	params.Set("limit", "8")
	params.Set("countrycodes", "ir")
	// A preference for results around the user, not a filter.
	params.Set("viewbox", fmt.Sprintf("%f,%f,%f,%f", lng-0.5, lat+0.5, lng+0.5, lat-0.5))
	var places []nominatimPlace
	if err := nominatimGet(ctx, "/search", params, &places); err != nil {
		return nil, err
	}
	results := make([]SearchResult, 0, len(places))
	for _, p := range places {
		if r, ok := p.result(); ok {
			results = append(results, r)
		}
	}
	return results, nil
}

func nominatimReverse(ctx context.Context, lat, lng float64) (*SearchResult, error) {
	params := url.Values{}
	params.Set("lat", fmt.Sprintf("%.5f", lat))
	params.Set("lon", fmt.Sprintf("%.5f", lng))
	params.Set("zoom", "18")
	var place nominatimPlace
	if err := nominatimGet(ctx, "/reverse", params, &place); err != nil {
		return nil, err
	}
	r, ok := place.reverse(lat, lng)
	if place.Error != "" || !ok {
		return nil, fmt.Errorf("nominatim: %w", upstream.ErrNoResult)
	}
	r.Lat, r.Lng = lat, lng
	return &r, nil
}

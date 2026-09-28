package handlers

import (
	"log"
	"net/http"
	"strconv"
	"strings"
	"unicode/utf8"

	"github.com/barrow/api/internal/services/maps"
	"github.com/barrow/api/internal/services/routing"
)

const (
	defaultBiasLat = 35.6892
	defaultBiasLng = 51.3890
)

// parseIranPoint reads lat/lng query params and reports whether they form a
// plausible point inside Iran's bounding box.
func parseIranPoint(r *http.Request) (float64, float64, bool) {
	lat, errLat := strconv.ParseFloat(r.URL.Query().Get("lat"), 64)
	lng, errLng := strconv.ParseFloat(r.URL.Query().Get("lng"), 64)
	if errLat != nil || errLng != nil {
		return 0, 0, false
	}
	if lat < 25 || lat > 39.8 || lng < 44 || lng > 63.4 {
		return 0, 0, false
	}
	return lat, lng, true
}

func SearchAddress(w http.ResponseWriter, r *http.Request) {
	query := strings.TrimSpace(r.URL.Query().Get("q"))
	if query == "" {
		writeErr(w, 400, "query required")
		return
	}
	if utf8.RuneCountInString(query) > 120 {
		writeErr(w, 400, "query too long")
		return
	}

	lat, lng, ok := parseIranPoint(r)
	if !ok {
		lat, lng = defaultBiasLat, defaultBiasLng
	}
	results, err := maps.SearchAddress(query, lat, lng)
	if err != nil {
		log.Printf("maps search: %v", err)
		writeErr(w, 502, "search failed")
		return
	}
	writeJSON(w, 200, map[string]any{"results": results})
}

func ReverseGeocode(w http.ResponseWriter, r *http.Request) {
	lat, lng, ok := parseIranPoint(r)
	if !ok {
		writeErr(w, 400, "lat and lng inside Iran required")
		return
	}
	result, err := maps.ReverseGeocode(lat, lng)
	if err != nil {
		log.Printf("maps reverse: %v", err)
		writeErr(w, 502, "reverse geocode failed")
		return
	}
	writeJSON(w, 200, result)
}

func WalkingRoute(w http.ResponseWriter, r *http.Request) {
	q := r.URL.Query()
	oLat, _ := strconv.ParseFloat(q.Get("originLat"), 64)
	oLng, _ := strconv.ParseFloat(q.Get("originLng"), 64)
	dLat, _ := strconv.ParseFloat(q.Get("destLat"), 64)
	dLng, _ := strconv.ParseFloat(q.Get("destLng"), 64)

	if oLat == 0 || oLng == 0 || dLat == 0 || dLng == 0 {
		writeErr(w, 400, "originLat, originLng, destLat, destLng required")
		return
	}

	// Prefer Neshan so the preview distance matches CreateOrder pricing.
	if neshanRoute, err := maps.GetWalkingRoute(oLat, oLng, dLat, dLng); err == nil {
		writeJSON(w, 200, neshanRoute)
		return
	} else {
		log.Printf("maps direction neshan: %v", err)
	}

	route, err := routing.GetWalkingRoute(oLat, oLng, dLat, dLng)
	if err != nil {
		writeErr(w, 502, "route failed: "+err.Error())
		return
	}
	writeJSON(w, 200, route)
}

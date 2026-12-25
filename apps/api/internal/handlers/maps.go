package handlers

import (
	"log"
	"math"
	"net/http"
	"strconv"
	"strings"
	"unicode/utf8"

	"github.com/barrow/api/internal/services/maps"
)

const (
	defaultBiasLat = 35.6892
	defaultBiasLng = 51.3890
)

// inIran is written so that NaN, which ParseFloat accepts, is outside.
func inIran(lat, lng float64) bool {
	return lat >= 25 && lat <= 39.8 && lng >= 44 && lng <= 63.4
}

// parseIranPoint reads lat/lng query params and reports whether they form a
// plausible point inside Iran's bounding box.
func parseIranPoint(r *http.Request) (float64, float64, bool) {
	lat, errLat := strconv.ParseFloat(r.URL.Query().Get("lat"), 64)
	lng, errLng := strconv.ParseFloat(r.URL.Query().Get("lng"), 64)
	if errLat != nil || errLng != nil || !inIran(lat, lng) {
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
	submitted := r.URL.Query().Get("submit") == "1"
	results, err := maps.Search(r.Context(), query, lat, lng, submitted)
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
	result, err := maps.Reverse(r.Context(), lat, lng)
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

	if !inIran(oLat, oLng) || !inIran(dLat, dLng) {
		writeErr(w, 400, "originLat, originLng, destLat, destLng inside Iran required")
		return
	}
	// A walk this long is a mistake; do not load the public routers with it.
	if math.Abs(oLat-dLat) > 1 || math.Abs(oLng-dLng) > 1 {
		writeErr(w, 400, "points too far apart for a walking route")
		return
	}

	route, err := maps.GetWalkingRoute(oLat, oLng, dLat, dLng)
	if err != nil {
		log.Printf("maps direction: %v", err)
		writeErr(w, 502, "route unavailable")
		return
	}
	w.Header().Set("X-Map-Provider", route.Provider)
	writeJSON(w, 200, route)
}

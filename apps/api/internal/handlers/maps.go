package handlers

import (
	"net/http"
	"strconv"

	"github.com/barrow/api/internal/services/maps"
	"github.com/barrow/api/internal/services/routing"
)

func SearchAddress(w http.ResponseWriter, r *http.Request) {
	query := r.URL.Query().Get("q")
	if query == "" {
		writeErr(w, 400, "query required")
		return
	}

	results, err := maps.SearchAddress(query)
	if err != nil {
		writeErr(w, 502, "search failed: "+err.Error())
		return
	}
	writeJSON(w, 200, map[string]any{"results": results})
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

	route, err := routing.GetWalkingRoute(oLat, oLng, dLat, dLng)
	if err != nil {
		writeErr(w, 502, "route failed: "+err.Error())
		return
	}
	writeJSON(w, 200, route)
}

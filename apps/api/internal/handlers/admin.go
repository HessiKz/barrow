package handlers

import (
	"context"
	"net/http"

	"github.com/barrow/api/internal/db"
)

func requireAdmin(w http.ResponseWriter, r *http.Request) (*Claims, bool) {
	c, ok := requireAuth(w, r)
	if !ok {
		return nil, false
	}
	if c.Role != "admin" {
		writeErr(w, http.StatusForbidden, "admin only")
		return nil, false
	}
	return c, true
}

func ListActiveCourierLocations(w http.ResponseWriter, r *http.Request) {
	if _, ok := requireAdmin(w, r); !ok {
		return
	}

	locations, err := db.ListActiveCourierLocations(context.Background(), dbPool())
	if err != nil {
		writeErr(w, http.StatusInternalServerError, "could not load courier locations")
		return
	}
	writeJSON(w, http.StatusOK, locations)
}

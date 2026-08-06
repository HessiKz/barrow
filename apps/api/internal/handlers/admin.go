package handlers

import (
	"context"
	"net/http"

	"github.com/barrow/api/internal/db"
)

func ListActiveCourierLocations(w http.ResponseWriter, r *http.Request) {
	claims, ok := requireAuth(w, r)
	if !ok {
		return
	}
	if claims.Role != "admin" {
		writeErr(w, http.StatusForbidden, "admin access required")
		return
	}

	locations, err := db.ListActiveCourierLocations(context.Background(), dbPool())
	if err != nil {
		writeErr(w, http.StatusInternalServerError, "could not load courier locations")
		return
	}
	writeJSON(w, http.StatusOK, locations)
}

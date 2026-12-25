package handlers

import (
	"context"
	"errors"
	"net/http"

	"github.com/barrow/api/internal/db"
	"github.com/barrow/api/internal/types"
	"github.com/jackc/pgx/v5"
)

// isCourierActor reports whether the session may use the courier panel.
// Admins operate every panel without going through courier KYC.
func isCourierActor(c *Claims) bool {
	return c != nil && (c.Role == "courier" || c.Role == "admin")
}

func requireCourierActor(w http.ResponseWriter, r *http.Request) (*Claims, bool) {
	c, ok := requireAuth(w, r)
	if !ok {
		return nil, false
	}
	if !isCourierActor(c) {
		writeErr(w, http.StatusForbidden, "courier role required")
		return nil, false
	}
	return c, true
}

// canAcceptOrders enforces the product rule: only KYC-approved couriers take trips; admins are exempt.
func canAcceptOrders(role, kycStatus string) bool {
	return role == "admin" || kycStatus == "approved"
}

// courierProfileFor loads the courier profile, creating a working profile for admins who never registered.
func courierProfileFor(ctx context.Context, c *Claims) (*types.CourierProfile, error) {
	p, err := db.GetCourierProfile(ctx, dbPool(), c.Sub)
	if err == nil || c.Role != "admin" || !errors.Is(err, pgx.ErrNoRows) {
		return p, err
	}
	if cerr := db.CreateCourierProfile(ctx, dbPool(), &types.CourierProfile{
		UserID:             c.Sub,
		Tier:               "on_foot",
		NationalIDPhotoURL: db.DraftPhotoPlaceholder,
		SelfiePhotoURL:     db.DraftPhotoPlaceholder,
		KycStatus:          "pending",
	}); cerr != nil {
		return nil, cerr
	}
	return db.GetCourierProfile(ctx, dbPool(), c.Sub)
}

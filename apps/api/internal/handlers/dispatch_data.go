package handlers

import (
	"context"
	"errors"
	"log"
	"time"

	"github.com/barrow/api/internal/db"
	"github.com/barrow/api/internal/dispatch"
	"github.com/barrow/api/internal/services/maps/upstream"
	"github.com/barrow/api/internal/services/routing"
)

// roadMatrix is the road times to one pickup; tests replace it.
var roadMatrix = routing.PickupMatrix

// valueSignal is nil until the weight says to use the learned table.
func valueSignal(ctx context.Context, weight float64) (func(dispatch.Point, time.Time) float64, error) {
	if weight <= 0 {
		return nil, nil
	}
	table, err := db.DispatchValues(ctx, dbPool())
	if err != nil {
		return nil, err
	}
	return table.At, nil
}

// roadLegs asks for road times; a leg without a Source keeps the estimate.
func roadLegs(ctx context.Context, tier string, from []dispatch.Point, to dispatch.Point) []dispatch.Leg {
	legs, err := roadMatrix(ctx, tier, from, to)
	if err != nil && !errors.Is(err, routing.ErrMatrixLimited) && !errors.Is(err, upstream.ErrCoolingDown) &&
		!errors.Is(err, upstream.ErrBusy) {
		log.Printf("dispatch: %v", err)
	}
	return legs
}

// dispatchHousekeeping runs with the sweeper.
func dispatchHousekeeping(ctx context.Context) {
	if err := db.PurgeDispatchOffers(ctx, dbPool()); err != nil && ctx.Err() == nil {
		log.Printf("purge dispatch offers: %v", err)
	}
	due, err := db.ClaimNightlyLearning(ctx, dbPool())
	if err == nil && due {
		err = db.LearnDispatch(ctx, dbPool())
	}
	if err != nil && ctx.Err() == nil {
		log.Printf("dispatch learning: %v", err)
	}
}

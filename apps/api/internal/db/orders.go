package db

import (
	"context"
	"fmt"
	"math/rand"

	"github.com/barrow/api/internal/types"
	"github.com/jackc/pgx/v5"
	"github.com/jackc/pgx/v5/pgxpool"
)

func CreateOrder(ctx context.Context, pool *pgxpool.Pool, o *types.Order) error {
	nextVal := fmt.Sprintf("PB-%06d", rand.Intn(1000000))
	row := pool.QueryRow(ctx, `INSERT INTO orders
		(order_number, customer_id, tier, origin_address, origin_lat, origin_lng,
		 destination_address, dest_lat, dest_lng, parcel_description, declared_weight_kg,
		 quoted_price, pricing_rule_id, status, payment_method)
		VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13,$14,$15)
		RETURNING id, order_number, status, created_at`,
		nextVal, o.CustomerID, o.Tier, o.OriginAddress, o.OriginLat, o.OriginLng,
		o.DestAddress, o.DestLat, o.DestLng, o.ParcelDescription, o.DeclaredWeightKg,
		o.QuotedPrice, o.PricingRuleID, "placed", o.PaymentMethod)
	err := row.Scan(&o.ID, &o.OrderNumber, &o.Status, &o.CreatedAt)
	if err != nil {
		return err
	}
	o.PaymentStatus = "pending"
	return nil
}

func TransitionOrderStatus(ctx context.Context, pool *pgxpool.Pool, orderID, from, to string) error {
	allowed := map[string]map[string]bool{
		"placed":                 {"matched": true, "cancelled": true},
		"matched":                {"picked_up": true, "weight_dispute_pending": true, "cancelled": true},
		"picked_up":              {"in_transit": true, "weight_dispute_pending": true, "cancelled": true},
		"weight_dispute_pending": {"in_transit": true, "cancelled": true, "picked_up": true},
		"in_transit":             {"delivered": true, "cancelled": true},
	}
	if !allowed[from][to] {
		return pgx.ErrNoRows
	}

	var query string
	switch to {
	case "matched":
		query = `UPDATE orders SET status=$1, matched_at=COALESCE(matched_at, now()), updated_at=now() WHERE id=$2 AND status=$3`
	case "picked_up":
		query = `UPDATE orders SET status=$1, picked_up_at=COALESCE(picked_up_at, now()), updated_at=now() WHERE id=$2 AND status=$3`
	case "delivered":
		query = `UPDATE orders SET status=$1, delivered_at=COALESCE(delivered_at, now()), updated_at=now() WHERE id=$2 AND status=$3`
	case "cancelled":
		query = `UPDATE orders SET status=$1, cancelled_at=COALESCE(cancelled_at, now()), updated_at=now() WHERE id=$2 AND status=$3`
	default:
		query = `UPDATE orders SET status=$1, updated_at=now() WHERE id=$2 AND status=$3`
	}

	tag, err := pool.Exec(ctx, query, to, orderID, from)
	if err != nil {
		return err
	}
	if tag.RowsAffected() == 0 {
		return pgx.ErrNoRows
	}
	return nil
}

func GetOrder(ctx context.Context, pool *pgxpool.Pool, orderID string) (*types.Order, error) {
	row := pool.QueryRow(ctx, `SELECT id, order_number, customer_id, courier_id, tier,
		origin_address, origin_lat, origin_lng, destination_address, dest_lat, dest_lng,
		walking_distance_m, parcel_description, declared_weight_kg, quoted_price, final_price,
		status, payment_method, payment_status, payment_ref_id, pricing_rule_id, commission_rule_id,
		commission_amount, courier_payout, matched_at, picked_up_at, delivered_at, cancelled_at,
		cancellation_reason, created_at, updated_at FROM orders WHERE id=$1`, orderID)
	return scanOrder(row)
}

func scanOrder(row pgx.Row) (*types.Order, error) {
	o := &types.Order{}
	err := row.Scan(&o.ID, &o.OrderNumber, &o.CustomerID, &o.CourierID, &o.Tier,
		&o.OriginAddress, &o.OriginLat, &o.OriginLng, &o.DestAddress, &o.DestLat, &o.DestLng,
		&o.WalkingDistanceM, &o.ParcelDescription, &o.DeclaredWeightKg, &o.QuotedPrice, &o.FinalPrice,
		&o.Status, &o.PaymentMethod, &o.PaymentStatus, &o.PaymentRefID, &o.PricingRuleID, &o.CommissionRuleID,
		&o.CommissionAmount, &o.CourierPayout, &o.MatchedAt, &o.PickedUpAt, &o.DeliveredAt, &o.CancelledAt,
		&o.CancellationReason, &o.CreatedAt, &o.UpdatedAt)
	if err != nil {
		return nil, err
	}
	return o, nil
}

const orderColumns = `id, order_number, customer_id, courier_id, tier,
	origin_address, origin_lat, origin_lng, destination_address, dest_lat, dest_lng,
	walking_distance_m, parcel_description, declared_weight_kg, quoted_price, final_price,
	status, payment_method, payment_status, payment_ref_id, pricing_rule_id, commission_rule_id,
	commission_amount, courier_payout, matched_at, picked_up_at, delivered_at, cancelled_at,
	cancellation_reason, created_at, updated_at`

func ListCustomerOrders(ctx context.Context, pool *pgxpool.Pool, customerID string) ([]types.Order, error) {
	rows, err := pool.Query(ctx, `SELECT `+orderColumns+` FROM orders WHERE customer_id=$1 ORDER BY created_at DESC LIMIT 50`, customerID)
	if err != nil {
		return nil, err
	}
	defer rows.Close()
	out := []types.Order{}
	for rows.Next() {
		o, err := scanOrder(rows)
		if err != nil {
			return nil, err
		}
		out = append(out, *o)
	}
	return out, nil
}

func CreateDispute(ctx context.Context, pool *pgxpool.Pool, d *types.WeightDispute) error {
	_, err := pool.Exec(ctx, `INSERT INTO weight_disputes
		(order_id, original_weight_kg, flagged_weight_kg, original_price, revised_price, flagged_by)
		VALUES ($1,$2,$3,$4,$5,$6)`,
		d.OrderID, d.OriginalWeightKg, d.FlaggedWeightKg, d.OriginalPrice, d.RevisedPrice, d.FlaggedBy)
	return err
}

func ResolveDispute(ctx context.Context, pool *pgxpool.Pool, orderID string, decision string) error {
	_, err := pool.Exec(ctx,
		`UPDATE weight_disputes SET customer_decision=$1, decided_at=now() WHERE order_id=$2`,
		decision, orderID)
	return err
}

const dispatchablePaymentSQL = `(payment_method IS DISTINCT FROM 'online' OR payment_status = 'paid')`

func ListAvailableOrders(ctx context.Context, pool *pgxpool.Pool, tier string) ([]types.Order, error) {
	// Show every open `placed` order that is payable for a courier (cash, or
	// online only after ZarinPal verify). Prefer the courier's own tier first.
	rows, err := pool.Query(ctx, `
		SELECT `+orderColumns+`
		FROM orders
		WHERE status='placed' AND `+dispatchablePaymentSQL+`
		ORDER BY CASE WHEN tier=$1 THEN 0 ELSE 1 END, created_at DESC
		LIMIT 50`, tier)
	if err != nil {
		return nil, err
	}
	defer rows.Close()
	out := []types.Order{}
	for rows.Next() {
		o, err := scanOrder(rows)
		if err != nil {
			return nil, err
		}
		out = append(out, *o)
	}
	return out, nil
}

func ListCourierOrders(ctx context.Context, pool *pgxpool.Pool, courierID string) ([]types.Order, error) {
	rows, err := pool.Query(ctx, `SELECT `+orderColumns+` FROM orders WHERE courier_id=$1 ORDER BY created_at DESC LIMIT 50`, courierID)
	if err != nil {
		return nil, err
	}
	defer rows.Close()
	out := []types.Order{}
	for rows.Next() {
		o, err := scanOrder(rows)
		if err != nil {
			return nil, err
		}
		out = append(out, *o)
	}
	return out, nil
}

func AcceptOrder(ctx context.Context, pool *pgxpool.Pool, orderID, courierID string) error {
	// Atomic: only accept if still placed AND courier has no other active job.
	tag, err := pool.Exec(ctx, `
		UPDATE orders
		SET courier_id=$1, status='matched', matched_at=now(), updated_at=now()
		WHERE id=$2
		  AND status='placed'
		  AND (payment_method IS DISTINCT FROM 'online' OR payment_status = 'paid')
		  AND NOT EXISTS (
			SELECT 1 FROM orders o2
			WHERE o2.courier_id=$1
			  AND o2.status IN ('matched','picked_up','weight_dispute_pending','in_transit')
		  )
	`, courierID, orderID)
	if err != nil {
		return err
	}
	if tag.RowsAffected() == 0 {
		return pgx.ErrNoRows
	}
	return nil
}

// CourierHasActiveOrder reports whether the courier already has a live delivery.
func CourierHasActiveOrder(ctx context.Context, pool *pgxpool.Pool, courierID string) (bool, error) {
	var exists bool
	err := pool.QueryRow(ctx, `
		SELECT EXISTS(
			SELECT 1 FROM orders
			WHERE courier_id=$1
			  AND status IN ('matched','picked_up','weight_dispute_pending','in_transit')
		)
	`, courierID).Scan(&exists)
	return exists, err
}

type CourierStats struct {
	CompletedTrips int     `json:"completedTrips"`
	TotalEarnings  int     `json:"totalEarnings"`
	AvgRating      float64 `json:"avgRating"`
}

func GetCourierStats(ctx context.Context, pool *pgxpool.Pool, courierID string) (*CourierStats, error) {
	stats := &CourierStats{}
	err := pool.QueryRow(ctx, `
		SELECT 
			COALESCE(COUNT(*) FILTER (WHERE status='delivered'), 0),
			COALESCE(SUM(COALESCE(courier_payout, 0)) FILTER (WHERE status='delivered'), 0),
			COALESCE(AVG(rating) FILTER (WHERE rating IS NOT NULL), 0)
		FROM orders WHERE courier_id=$1
	`, courierID).Scan(&stats.CompletedTrips, &stats.TotalEarnings, &stats.AvgRating)
	if err != nil {
		return nil, err
	}
	return stats, nil
}

package db

import (
	"context"
	crand "crypto/rand"
	"errors"
	"fmt"
	"math/big"
	"math/rand"
	"strings"
	"time"

	"github.com/barrow/api/internal/types"
	"github.com/jackc/pgx/v5"
	"github.com/jackc/pgx/v5/pgconn"
	"github.com/jackc/pgx/v5/pgxpool"
)

func RandomOrderNumber() string {
	n, err := crand.Int(crand.Reader, big.NewInt(90000000))
	if err != nil {
		return fmt.Sprintf("%d", 10000000+rand.Intn(90000000))
	}
	return fmt.Sprintf("%d", n.Int64()+10000000)
}

func isUniqueViolation(err error) bool {
	var pgErr *pgconn.PgError
	return errors.As(err, &pgErr) && pgErr.Code == "23505"
}

func CreateOrder(ctx context.Context, pool *pgxpool.Pool, o *types.Order) error {
	if o.PaidBy == "" {
		o.PaidBy = "sender"
	}
	var last error
	for attempt := 0; attempt < 24; attempt++ {
		nextVal := RandomOrderNumber()
		row := pool.QueryRow(ctx, `INSERT INTO orders
			(order_number, customer_id, tier, origin_address, origin_lat, origin_lng,
			 destination_address, dest_lat, dest_lng, walking_distance_m,
			 parcel_description, declared_weight_kg,
			 quoted_price, pricing_rule_id, status, payment_method, paid_by,
			 recipient_name, recipient_phone)
			VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13,$14,$15,$16,$17,$18,$19)
			RETURNING id, order_number, status, created_at`,
			nextVal, o.CustomerID, o.Tier, o.OriginAddress, o.OriginLat, o.OriginLng,
			o.DestAddress, o.DestLat, o.DestLng, o.WalkingDistanceM,
			o.ParcelDescription, o.DeclaredWeightKg,
			o.QuotedPrice, o.PricingRuleID, "placed", o.PaymentMethod, o.PaidBy,
			o.RecipientName, o.RecipientPhone)
		err := row.Scan(&o.ID, &o.OrderNumber, &o.Status, &o.CreatedAt)
		if err == nil {
			o.PaymentStatus = "pending"
			return nil
		}
		last = err
		if !isUniqueViolation(err) {
			return err
		}
	}
	return last
}

func TransitionOrderStatus(ctx context.Context, pool *pgxpool.Pool, orderID, from, to string) error {
	allowed := map[string]map[string]bool{
		"placed":                 {"matched": true, "cancelled": true},
		"matched":                {"picked_up": true, "weight_dispute_pending": true, "cancelled": true},
		"picked_up":              {"in_transit": true, "weight_dispute_pending": true, "cancelled": true},
		"weight_dispute_pending": {"in_transit": true, "cancelled": true, "picked_up": true},
		"in_transit":             {"delivered": true, "weight_dispute_pending": true, "cancelled": true},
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

func CancelOpenOrder(ctx context.Context, pool *pgxpool.Pool, orderID, reason string) error {
	if strings.TrimSpace(reason) == "" {
		reason = "لغو سفارش"
	}
	tag, err := pool.Exec(ctx, `
		UPDATE orders
		SET status='cancelled', cancelled_at=COALESCE(cancelled_at, now()),
		    cancellation_reason=$2, updated_at=now()
		WHERE (id::text=$1 OR order_number=$1)
		  AND status NOT IN ('delivered','paid','closed','cancelled')`, orderID, reason)
	if err != nil {
		return err
	}
	if tag.RowsAffected() == 0 {
		return pgx.ErrNoRows
	}
	return nil
}

func GetOrder(ctx context.Context, pool *pgxpool.Pool, orderID string) (*types.Order, error) {
	row := pool.QueryRow(ctx, `SELECT `+orderColumns+` FROM orders WHERE id::text=$1 OR order_number=$1`, orderID)
	return scanOrder(row)
}

func scanOrder(row pgx.Row) (*types.Order, error) {
	o := &types.Order{}
	err := row.Scan(&o.ID, &o.OrderNumber, &o.CustomerID, &o.CourierID, &o.Tier,
		&o.OriginAddress, &o.OriginLat, &o.OriginLng, &o.DestAddress, &o.DestLat, &o.DestLng,
		&o.WalkingDistanceM, &o.ParcelDescription, &o.DeclaredWeightKg, &o.QuotedPrice, &o.FinalPrice,
		&o.Status, &o.PaymentMethod, &o.PaymentStatus, &o.PaymentRefID, &o.PaidBy, &o.PricingRuleID, &o.CommissionRuleID,
		&o.CommissionAmount, &o.CourierPayout, &o.MatchedAt, &o.PickedUpAt, &o.DeliveredAt, &o.CancelledAt,
		&o.CancellationReason, &o.CreatedAt, &o.UpdatedAt, &o.RecipientName, &o.RecipientPhone)
	if err != nil {
		return nil, err
	}
	return o, nil
}

const orderColumns = `id, order_number, customer_id, courier_id, tier,
	origin_address, origin_lat, origin_lng, destination_address, dest_lat, dest_lng,
	walking_distance_m, parcel_description, declared_weight_kg, quoted_price, final_price,
	status, payment_method, payment_status, payment_ref_id, paid_by, pricing_rule_id, commission_rule_id,
	commission_amount, courier_payout, matched_at, picked_up_at, delivered_at, cancelled_at,
	cancellation_reason, created_at, updated_at, recipient_name, recipient_phone`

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
	row := pool.QueryRow(ctx, `INSERT INTO weight_disputes
		(order_id, original_weight_kg, flagged_weight_kg, original_price, revised_price, flagged_by)
		VALUES ($1,$2,$3,$4,$5,$6)
		RETURNING id, customer_decision, created_at`,
		d.OrderID, d.OriginalWeightKg, d.FlaggedWeightKg, d.OriginalPrice, d.RevisedPrice, d.FlaggedBy)
	return row.Scan(&d.ID, &d.CustomerDecision, &d.CreatedAt)
}

func GetWeightDisputeByOrder(ctx context.Context, pool *pgxpool.Pool, orderID string) (*types.WeightDispute, error) {
	row := pool.QueryRow(ctx, `SELECT id, order_id, original_weight_kg::float8, flagged_weight_kg::float8,
		original_price::int, revised_price::int, customer_decision, flagged_by, created_at, decided_at
		FROM weight_disputes WHERE order_id::text=$1 OR order_id=(SELECT id FROM orders WHERE order_number=$1)
		ORDER BY created_at DESC LIMIT 1`, orderID)
	d := &types.WeightDispute{}
	err := row.Scan(&d.ID, &d.OrderID, &d.OriginalWeightKg, &d.FlaggedWeightKg, &d.OriginalPrice, &d.RevisedPrice,
		&d.CustomerDecision, &d.FlaggedBy, &d.CreatedAt, &d.DecidedAt)
	if err != nil {
		return nil, err
	}
	return d, nil
}

func ApplyCustomerDisputeDecision(ctx context.Context, pool *pgxpool.Pool, orderID, decision string) error {
	tx, err := pool.Begin(ctx)
	if err != nil {
		return err
	}
	defer tx.Rollback(ctx)
	var oid string
	var revised int
	err = tx.QueryRow(ctx, `SELECT d.order_id, d.revised_price::int
		FROM weight_disputes d
		JOIN orders o ON o.id=d.order_id
		WHERE (o.id::text=$1 OR o.order_number=$1) AND d.customer_decision='pending'`, orderID).
		Scan(&oid, &revised)
	if err != nil {
		return err
	}
	if _, err := tx.Exec(ctx, `UPDATE weight_disputes SET customer_decision=$1, decided_at=now() WHERE order_id=$2 AND customer_decision='pending'`, decision, oid); err != nil {
		return err
	}
	if decision == "accepted" {
		if _, err := tx.Exec(ctx, `UPDATE orders SET final_price=$1, status='picked_up', updated_at=now() WHERE id=$2 AND status='weight_dispute_pending'`, revised, oid); err != nil {
			return err
		}
	} else {
		if _, err := tx.Exec(ctx, `UPDATE orders SET status='cancelled', cancelled_at=COALESCE(cancelled_at, now()), cancellation_reason='رد قیمت اصلاح‌شده توسط فرستنده', updated_at=now() WHERE id=$1 AND status='weight_dispute_pending'`, oid); err != nil {
			return err
		}
	}
	return tx.Commit(ctx)
}

func ResolveDispute(ctx context.Context, pool *pgxpool.Pool, orderID string, decision string) error {
	_, err := pool.Exec(ctx,
		`UPDATE weight_disputes SET customer_decision=$1, decided_at=now() WHERE order_id=$2`,
		decision, orderID)
	return err
}

func ListAvailableOrders(ctx context.Context, pool *pgxpool.Pool, tier string) ([]types.Order, error) {
	// Show every open `placed` order. Payment happens after a courier accepts.
	rows, err := pool.Query(ctx, `
		SELECT `+orderColumns+`
		FROM orders
		WHERE status='placed'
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

type EarnTrip struct {
	ID          string    `json:"id"`
	OrderNumber string    `json:"orderNumber"`
	Tier        string    `json:"tier"`
	DeliveredAt time.Time `json:"deliveredAt"`
	Fare        int       `json:"fare"`
	Earn        int       `json:"earn"`
}

type CourierStats struct {
	CompletedTrips int        `json:"completedTrips"`
	TodayTrips     int        `json:"todayTrips"`
	WeekTrips      int        `json:"weekTrips"`
	MonthTrips     int        `json:"monthTrips"`
	TotalEarnings  int        `json:"totalEarnings"`
	TodayEarnings  int        `json:"todayEarnings"`
	WeekEarnings   int        `json:"weekEarnings"`
	MonthEarnings  int        `json:"monthEarnings"`
	WalletBalance  int        `json:"walletBalance"`
	AvgRating      float64    `json:"avgRating"`
	Trips          []EarnTrip `json:"trips"`
}

// Courier take-home: recorded payout, otherwise the fare the sender paid.
func courierEarnAmount(payout, final *int, quoted int) int {
	if payout != nil && *payout > 0 {
		return *payout
	}
	if final != nil && *final > 0 {
		return *final
	}
	if quoted > 0 {
		return quoted
	}
	return 0
}

const courierEarnExpr = `COALESCE(NULLIF(courier_payout, 0), COALESCE(NULLIF(final_price, 0), quoted_price))`
const courierLocalAt = `timezone('Asia/Tehran', COALESCE(delivered_at, updated_at))`

func orderEarnSQL(filter string) string {
	return `COALESCE(SUM(` + courierEarnExpr + `) FILTER (WHERE status='delivered'` + filter + `), 0)`
}

func orderTripSQL(filter string) string {
	return `COALESCE(COUNT(*) FILTER (WHERE status='delivered'` + filter + `), 0)`
}

func GetCourierStats(ctx context.Context, pool *pgxpool.Pool, courierID string) (*CourierStats, error) {
	stats := &CourierStats{Trips: []EarnTrip{}}
	now := `timezone('Asia/Tehran', now())`
	local := courierLocalAt
	today := ` AND ` + local + `::date = ` + now + `::date`
	week := ` AND ` + local + `::date >= (` + now + `::date - ((EXTRACT(DOW FROM ` + now + `)::int + 1) % 7))`
	month := ` AND date_trunc('month', ` + local + `) = date_trunc('month', ` + now + `)`
	err := pool.QueryRow(ctx, `
		SELECT
			`+orderTripSQL("")+`,
			`+orderTripSQL(today)+`,
			`+orderTripSQL(week)+`,
			`+orderTripSQL(month)+`,
			`+orderEarnSQL("")+`,
			`+orderEarnSQL(today)+`,
			`+orderEarnSQL(week)+`,
			`+orderEarnSQL(month)+`,
			COALESCE((SELECT rating FROM courier_profiles WHERE user_id=$1), 0)
		FROM orders WHERE courier_id=$1
	`, courierID).Scan(
		&stats.CompletedTrips, &stats.TodayTrips, &stats.WeekTrips, &stats.MonthTrips,
		&stats.TotalEarnings, &stats.TodayEarnings, &stats.WeekEarnings, &stats.MonthEarnings,
		&stats.AvgRating,
	)
	if err != nil {
		return nil, err
	}
	rows, err := pool.Query(ctx, `
		SELECT id::text, order_number, tier::text,
		       COALESCE(delivered_at, updated_at),
		       COALESCE(NULLIF(final_price, 0), quoted_price)::int,
		       `+courierEarnExpr+`::int
		FROM orders
		WHERE courier_id=$1 AND status='delivered'
		ORDER BY COALESCE(delivered_at, updated_at) DESC
		LIMIT 40`, courierID)
	if err != nil {
		return nil, err
	}
	defer rows.Close()
	for rows.Next() {
		var t EarnTrip
		if err := rows.Scan(&t.ID, &t.OrderNumber, &t.Tier, &t.DeliveredAt, &t.Fare, &t.Earn); err != nil {
			return nil, err
		}
		stats.Trips = append(stats.Trips, t)
	}
	if err := rows.Err(); err != nil {
		return nil, err
	}
	_, bal, werr := GetWallet(ctx, pool, courierID)
	if werr == nil {
		stats.WalletBalance = bal
	}
	return stats, nil
}

func ListOrderMessages(ctx context.Context, pool *pgxpool.Pool, orderID string) ([]types.OrderMessage, error) {
	rows, err := pool.Query(ctx, `
		SELECT id, order_id, sender_id, sender_role, message, created_at
		FROM order_messages WHERE order_id=$1 ORDER BY created_at ASC LIMIT 200`, orderID)
	if err != nil {
		return nil, err
	}
	defer rows.Close()
	out := []types.OrderMessage{}
	for rows.Next() {
		var m types.OrderMessage
		if err := rows.Scan(&m.ID, &m.OrderID, &m.SenderID, &m.SenderRole, &m.Message, &m.CreatedAt); err != nil {
			return nil, err
		}
		out = append(out, m)
	}
	return out, rows.Err()
}

func AddOrderMessage(ctx context.Context, pool *pgxpool.Pool, orderID, senderID, senderRole, message string) (*types.OrderMessage, error) {
	m := &types.OrderMessage{}
	err := pool.QueryRow(ctx, `
		INSERT INTO order_messages (order_id, sender_id, sender_role, message)
		VALUES ($1,$2,$3,$4)
		RETURNING id, order_id, sender_id, sender_role, message, created_at`,
		orderID, senderID, senderRole, strings.TrimSpace(message)).
		Scan(&m.ID, &m.OrderID, &m.SenderID, &m.SenderRole, &m.Message, &m.CreatedAt)
	if err != nil {
		return nil, err
	}
	return m, nil
}

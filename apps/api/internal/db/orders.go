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

// ErrRequestUsed means this attempt has already made its order.
var ErrRequestUsed = errors.New("request already used")

func isRequestTaken(err error) bool {
	var pgErr *pgconn.PgError
	return errors.As(err, &pgErr) && pgErr.ConstraintName == "orders_request_uq"
}

// OrderByRequest is the order a client's attempt made; pgx.ErrNoRows if none.
func OrderByRequest(ctx context.Context, pool *pgxpool.Pool, customerID, requestID string) (*types.Order, error) {
	return scanOrder(pool.QueryRow(ctx, `SELECT `+orderColumns+` FROM orders
		WHERE customer_id=$1 AND client_request_id=$2`, customerID, requestID))
}

func CreateOrder(ctx context.Context, pool *pgxpool.Pool, o *types.Order) error {
	if o.PaidBy == "" {
		o.PaidBy = "sender"
	}
	var last error
	for attempt := 0; attempt < 24; attempt++ {
		nextVal := RandomOrderNumber()
		row := pool.QueryRow(ctx, `WITH o AS (INSERT INTO orders
			(order_number, customer_id, tier, origin_address, origin_lat, origin_lng,
			 destination_address, dest_lat, dest_lng, walking_distance_m,
			 parcel_description, declared_weight_kg,
			 quoted_price, pricing_rule_id, status, payment_method, paid_by,
			 recipient_name, recipient_phone, client_request_id, walking_duration_s)
			VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13,$14,$15,$16,$17,$18,$19,NULLIF($20,''),$21)
			RETURNING id, order_number, status, created_at),
			d AS (INSERT INTO order_dispatch (order_id, shadow, next_attempt_at)
			  SELECT o.id, c.mode='shadow', now() FROM o, dispatch_config c WHERE c.mode <> 'off')
			SELECT id, order_number, status, created_at FROM o`,
			nextVal, o.CustomerID, o.Tier, o.OriginAddress, o.OriginLat, o.OriginLng,
			o.DestAddress, o.DestLat, o.DestLng, o.WalkingDistanceM,
			o.ParcelDescription, o.DeclaredWeightKg,
			o.QuotedPrice, o.PricingRuleID, "placed", o.PaymentMethod, o.PaidBy,
			o.RecipientName, o.RecipientPhone, o.RequestID, o.WalkingDurationSec)
		err := row.Scan(&o.ID, &o.OrderNumber, &o.Status, &o.CreatedAt)
		if err == nil {
			o.PaymentStatus = "pending"
			return nil
		}
		last = err
		if isRequestTaken(err) {
			return ErrRequestUsed
		}
		if !isUniqueViolation(err) {
			return err
		}
	}
	return last
}

// With byCourier the order must still be that courier's.
func TransitionOrderStatus(ctx context.Context, pool *pgxpool.Pool, orderID, from, to string, byCourier ...string) error {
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

	args := []any{to, orderID, from}
	if len(byCourier) > 0 {
		query += ` AND courier_id=$4`
		args = append(args, byCourier[0])
	}
	tag, err := pool.Exec(ctx, query, args...)
	if err != nil {
		return err
	}
	if tag.RowsAffected() == 0 {
		return pgx.ErrNoRows
	}
	return nil
}

func GetOrder(ctx context.Context, pool *pgxpool.Pool, orderID string) (*types.Order, error) {
	row := pool.QueryRow(ctx, `SELECT `+orderColumns+` FROM orders WHERE `+orderKey(orderID)+`=$1`, orderID)
	return scanOrder(row)
}

// orderScanTargets must stay in the order of orderColumns.
func orderScanTargets(o *types.Order) []any {
	return []any{&o.ID, &o.OrderNumber, &o.CustomerID, &o.CourierID, &o.Tier,
		&o.OriginAddress, &o.OriginLat, &o.OriginLng, &o.DestAddress, &o.DestLat, &o.DestLng,
		&o.WalkingDistanceM, &o.ParcelDescription, &o.DeclaredWeightKg, &o.QuotedPrice, &o.FinalPrice,
		&o.Status, &o.PaymentMethod, &o.PaymentStatus, &o.PaymentRefID, &o.PaidBy, &o.PricingRuleID, &o.CommissionRuleID,
		&o.CommissionAmount, &o.CourierPayout, &o.MatchedAt, &o.PickedUpAt, &o.DeliveredAt, &o.CancelledAt,
		&o.CancellationReason, &o.CreatedAt, &o.UpdatedAt, &o.RecipientName, &o.RecipientPhone,
		&o.PaidAmount, &o.CashCollected, &o.WalkingDurationSec}
}

func scanOrder(row pgx.Row) (*types.Order, error) {
	o := &types.Order{}
	if err := row.Scan(orderScanTargets(o)...); err != nil {
		return nil, err
	}
	o.AmountDue = AmountDue(o)
	return o, nil
}

// orderKey picks the indexed column for an id that may be a UUID or an order number.
func orderKey(id string) string {
	if len(id) == 36 && strings.Count(id, "-") == 4 {
		return "id"
	}
	return "order_number"
}

const orderColumns = `id, order_number, customer_id, courier_id, tier,
	origin_address, origin_lat, origin_lng, destination_address, dest_lat, dest_lng,
	walking_distance_m, parcel_description, declared_weight_kg, quoted_price, final_price,
	status, payment_method, payment_status, payment_ref_id, paid_by, pricing_rule_id, commission_rule_id,
	commission_amount, courier_payout, matched_at, picked_up_at, delivered_at, cancelled_at,
	cancellation_reason, created_at, updated_at, recipient_name, recipient_phone, paid_amount, cash_collected, walking_duration_s`

// runningStatuses are the orders still under way: the set the customer app calls active
// (apps/web lib/orders/status.ts, ACTIVE_STATUSES). They lead the lists below, so a running
// order is never cut off by the cap of newer orders. dispatch.go's activeStatuses leaves out
// 'placed' on purpose (it means a courier holds the order); this list does not.
const runningStatuses = `('placed','matched','picked_up','weight_dispute_pending','in_transit')`

// orderListCap is how many orders the lists return: the newest, after the running ones.
const orderListCap = 50

// orderListOrder: running first, then newest first. The owner's index (customer_id or
// courier_id) still narrows the rows to one person; the sort then reads all of that person's
// orders, not just the first 50 of the index. EXPLAIN on staging shows a bitmap scan and a top-N
// sort, which is cheap for one person's orders.
const orderListOrder = `(status IN ` + runningStatuses + `) DESC, created_at DESC`

func ListCustomerOrders(ctx context.Context, pool *pgxpool.Pool, customerID string) ([]types.Order, error) {
	rows, err := pool.Query(ctx, `SELECT `+orderColumns+` FROM orders WHERE customer_id=$1 ORDER BY `+orderListOrder+` LIMIT `+fmt.Sprint(orderListCap), customerID)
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
	return out, rows.Err()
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

func ListCourierOrders(ctx context.Context, pool *pgxpool.Pool, courierID string) ([]types.Order, error) {
	rows, err := pool.Query(ctx, `SELECT `+orderColumns+` FROM orders WHERE courier_id=$1 ORDER BY `+orderListOrder+` LIMIT `+fmt.Sprint(orderListCap), courierID)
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
	return out, rows.Err()
}

// ErrCourierBusy means the courier already has a live delivery.
var ErrCourierBusy = errors.New("courier has active order")

// AcceptOrder assigns a placed order. With requireTier the order must match the
// courier's active tier. A per-courier lock stops two parallel accepts. While
// an order is being offered, only the courier holding the offer may take it.
func AcceptOrder(ctx context.Context, pool *pgxpool.Pool, orderID, courierID string, requireTier bool) error {
	tx, err := pool.Begin(ctx)
	if err != nil {
		return err
	}
	defer tx.Rollback(ctx)
	if err := lockCourierTx(ctx, tx, courierID); err != nil {
		return err
	}
	var busy bool
	if err := tx.QueryRow(ctx, `SELECT EXISTS(SELECT 1 FROM orders WHERE courier_id=$1
		AND status IN `+activeStatuses+`)`, courierID).Scan(&busy); err != nil {
		return err
	}
	if busy {
		return ErrCourierBusy
	}
	// The order row first, so the dispatch state read next cannot change.
	if _, err := tx.Exec(ctx, `SELECT 1 FROM orders WHERE id=$1 FOR UPDATE`, orderID); err != nil {
		return err
	}
	var allowed, searching, offered bool
	err = tx.QueryRow(ctx, `SELECT
		NOT $3::boolean OR COALESCE(o.customer_id <> $1 AND o.tier = (SELECT tier FROM courier_profiles WHERE user_id=$1), false),
		EXISTS(SELECT 1 FROM order_dispatch d JOIN dispatch_config c ON c.mode='on'
		  WHERE d.order_id=o.id AND d.phase='searching' AND NOT d.shadow),
		EXISTS(SELECT 1 FROM dispatch_offers f WHERE f.order_id=o.id AND f.courier_id=$1 AND f.status='pending'
		  AND f.expires_at + make_interval(secs => $4) > clock_timestamp())
		FROM orders o WHERE o.id=$2 AND o.status='placed'`, courierID, orderID, requireTier, offerGraceSeconds).
		Scan(&allowed, &searching, &offered)
	if err != nil {
		return err
	}
	if !allowed {
		return pgx.ErrNoRows
	}
	if requireTier && searching && !offered {
		return ErrOfferedToOther
	}
	if err := assignOrderTx(ctx, tx, orderID, courierID); err != nil {
		return err
	}
	return tx.Commit(ctx)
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
	// WeekDays is the current Tehran week, Saturday first, all seven days.
	WeekDays []EarnDay `json:"weekDays"`
}

type EarnDay struct {
	Date     string `json:"date"`
	Trips    int    `json:"trips"`
	Earnings int    `json:"earnings"`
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

// A delivered order stays completed after it is marked paid or closed.
const courierCompleted = `status IN ('delivered','paid','closed')`

// CourierCompletedTrips counts the orders the courier has delivered.
func CourierCompletedTrips(ctx context.Context, pool *pgxpool.Pool, courierID string) (n int, err error) {
	err = pool.QueryRow(ctx, `SELECT count(*) FROM orders WHERE courier_id=$1 AND `+courierCompleted, courierID).Scan(&n)
	return n, err
}

func orderEarnSQL(filter string) string {
	return `COALESCE(SUM(` + courierEarnExpr + `) FILTER (WHERE ` + courierCompleted + filter + `), 0)`
}

func orderTripSQL(filter string) string {
	return `COALESCE(COUNT(*) FILTER (WHERE ` + courierCompleted + filter + `), 0)`
}

func GetCourierStats(ctx context.Context, pool *pgxpool.Pool, courierID string) (*CourierStats, error) {
	stats := &CourierStats{Trips: []EarnTrip{}}
	now := `timezone('Asia/Tehran', now())`
	local := courierLocalAt
	today := ` AND ` + local + `::date = ` + now + `::date`
	weekStart := `(` + now + `::date - ((EXTRACT(DOW FROM ` + now + `)::int + 1) % 7))`
	week := ` AND ` + local + `::date >= ` + weekStart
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
		WHERE courier_id=$1 AND `+courierCompleted+`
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
	days, err := pool.Query(ctx, `
		SELECT to_char(`+weekStart+` + i, 'YYYY-MM-DD'), count(o.id), COALESCE(SUM(`+courierEarnExpr+`), 0)::int
		FROM generate_series(0, 6) i
		LEFT JOIN orders o ON o.courier_id=$1 AND o.`+courierCompleted+`
			AND `+local+`::date = `+weekStart+` + i
		GROUP BY i ORDER BY i`, courierID)
	if err != nil {
		return nil, err
	}
	if stats.WeekDays, err = pgx.CollectRows(days, pgx.RowToStructByPos[EarnDay]); err != nil {
		return nil, err
	}
	if _, stats.WalletBalance, err = GetWallet(ctx, pool, courierID); err != nil {
		return nil, err
	}
	return stats, nil
}

func ListOrderMessages(ctx context.Context, pool *pgxpool.Pool, orderID string) ([]types.OrderMessage, error) {
	rows, err := pool.Query(ctx, `
		SELECT id, order_id, sender_id, sender_role, message, created_at
		FROM order_messages WHERE order_id=$1
		  AND created_at >= COALESCE((SELECT released_at FROM order_dispatch WHERE order_id=$1), '-infinity')
		ORDER BY created_at ASC LIMIT 200`, orderID)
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

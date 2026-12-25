package db

// What the dispatcher loop reads and writes. Two loops may run at once: every
// write checks again under the order lock, and the unique indexes decide.

import (
	"context"
	"errors"
	"time"

	"github.com/jackc/pgx/v5"
	"github.com/jackc/pgx/v5/pgxpool"
)

// ErrOfferSkipped: the order or courier changed since they were matched.
var ErrOfferSkipped = errors.New("offer not made")

type DispatchState struct {
	Mode          string
	OfferSeconds  int
	MaxRounds     int
	SearchSeconds int
	HoldSeconds   int
	ValueWeight   float64
	// What there is to do, so that an idle tick costs this one query.
	Stale, Expired, Due bool
}

// searchStale is a search left over from another mode. c is dispatch_config.
const searchStale = `d.phase='searching' AND d.next_attempt_at IS NOT NULL
	AND (c.mode='off' OR d.shadow <> (c.mode='shadow'))`

const dispatchStateSQL = `SELECT c.mode, c.offer_seconds, c.max_rounds, c.search_seconds, c.hold_seconds, c.value_weight,
	(c.mode <> 'on' AND EXISTS(SELECT 1 FROM dispatch_offers WHERE status='pending'))
	  OR EXISTS(SELECT 1 FROM order_dispatch d WHERE ` + searchStale + `),
	EXISTS(SELECT 1 FROM dispatch_offers WHERE status='pending' AND expires_at <= now() - make_interval(secs => $1)),
	EXISTS(SELECT 1 FROM order_dispatch d WHERE d.phase='searching' AND d.next_attempt_at <= now())
	FROM dispatch_config c`

func ReadDispatchState(ctx context.Context, pool *pgxpool.Pool) (s DispatchState, err error) {
	err = pool.QueryRow(ctx, dispatchStateSQL, offerGraceSeconds).Scan(&s.Mode, &s.OfferSeconds, &s.MaxRounds,
		&s.SearchSeconds, &s.HoldSeconds, &s.ValueWeight, &s.Stale, &s.Expired, &s.Due)
	return s, err
}

// CloseStaleSearches ends what a change of mode left behind: pending offers are
// cancelled and searching orders opened.
func CloseStaleSearches(ctx context.Context, pool *pgxpool.Pool) error {
	tx, err := pool.Begin(ctx)
	if err != nil {
		return err
	}
	defer tx.Rollback(ctx)
	rows, err := tx.Query(ctx, `SELECT o.id::text FROM orders o, dispatch_config c WHERE
		o.id IN (SELECT d.order_id FROM order_dispatch d WHERE `+searchStale+`)
		OR (c.mode <> 'on' AND o.id IN (SELECT order_id FROM dispatch_offers WHERE status='pending'))
		ORDER BY o.id FOR UPDATE OF o`)
	if err != nil {
		return err
	}
	ids, err := pgx.CollectRows(rows, pgx.RowTo[string])
	if err != nil {
		return err
	}
	if _, err := tx.Exec(ctx, `UPDATE dispatch_offers SET status='cancelled', responded_at=clock_timestamp()
		WHERE order_id = ANY($1::uuid[]) AND status='pending'
		  AND (SELECT mode FROM dispatch_config) <> 'on'`, ids); err != nil {
		return err
	}
	if _, err := tx.Exec(ctx, `UPDATE order_dispatch SET phase='open', opened_at=now(), open_reason='mode_changed',
		next_attempt_at=NULL, hold_courier_id=NULL, updated_at=now()
		WHERE order_id = ANY($1::uuid[]) AND phase='searching'`, ids); err != nil {
		return err
	}
	return tx.Commit(ctx)
}

// ExpireOffers ends the offers nobody answered in time.
func ExpireOffers(ctx context.Context, pool *pgxpool.Pool) error {
	tx, err := pool.Begin(ctx)
	if err != nil {
		return err
	}
	defer tx.Rollback(ctx)
	// Rows somebody is answering right now are left for them.
	rows, err := tx.Query(ctx, `UPDATE dispatch_offers SET status='expired'
		WHERE id IN (SELECT id FROM dispatch_offers WHERE status='pending'
		    AND expires_at <= now() - make_interval(secs => $1) ORDER BY id FOR UPDATE SKIP LOCKED)
		  AND status='pending'
		RETURNING order_id::text`, offerGraceSeconds)
	if err != nil {
		return err
	}
	ids, err := pgx.CollectRows(rows, pgx.RowTo[string])
	if err != nil {
		return err
	}
	if _, err := tx.Exec(ctx, `UPDATE order_dispatch SET next_attempt_at=now(), updated_at=now()
		WHERE order_id = ANY($1::uuid[]) AND next_attempt_at IS NOT NULL`, ids); err != nil {
		return err
	}
	return tx.Commit(ctx)
}

// DueOrder is a searching order that has no offer out.
type DueOrder struct {
	ID, Tier, CustomerID, Status string
	PickupLat, PickupLng         float64
	DropLat, DropLng             float64
	Rounds, HeldS                int
	Shadow                       bool
	WaitS                        float64
	CreatedAt                    time.Time
}

func DueOrders(ctx context.Context, pool *pgxpool.Pool, limit int) ([]DueOrder, error) {
	rows, err := pool.Query(ctx, `
		SELECT o.id::text, o.tier::text, o.customer_id::text, o.status::text,
		  o.origin_lat::float8, o.origin_lng::float8, o.dest_lat::float8, o.dest_lng::float8,
		  d.rounds, d.held_s, d.shadow, EXTRACT(EPOCH FROM now() - d.search_started_at)::float8, o.created_at
		FROM order_dispatch d JOIN orders o ON o.id=d.order_id
		WHERE d.phase='searching' AND d.next_attempt_at <= now()
		  AND NOT EXISTS (SELECT 1 FROM dispatch_offers f WHERE f.order_id=d.order_id AND f.status='pending')
		ORDER BY d.search_started_at, o.id LIMIT $1`, limit)
	if err != nil {
		return nil, err
	}
	return pgx.CollectRows(rows, pgx.RowToStructByPos[DueOrder])
}

// Candidate is a courier who passes the account rules for one order.
type Candidate struct {
	ID                 string
	Lat, Lng, DistM    float64
	FixAgeS, IdleS     float64
	Offers, Unanswered int
	PrefLat, PrefLng   *float64
	TripLat, TripLng   *float64 // in_transit: where this trip ends
}

const candidateLimit = 60

// candidateSQL: $1 lng, $2 lat of the pickup, $3 tier, $4 sender, $5 order,
// $6 the widest ring in metres. ST_DWithin on current_location uses the GiST
// index, so the cost follows the couriers nearby, not all of them.
const candidateSQL = `
SELECT cp.user_id::text, ST_Y(cp.current_location::geometry), ST_X(cp.current_location::geometry),
  ST_Distance(cp.current_location, pt.g),
  GREATEST(EXTRACT(EPOCH FROM now() - cp.location_at), 0)::float8,
  COALESCE(GREATEST(EXTRACT(EPOCH FROM now() - GREATEST(cp.online_since,
    (SELECT max(t.delivered_at) FROM (SELECT delivered_at FROM orders WHERE courier_id=cp.user_id ORDER BY created_at DESC LIMIT 5) t))), 0), 0)::float8,
  h.offers, h.unanswered, p.pref_dest_lat, p.pref_dest_lng, act.lat, act.lng
FROM (SELECT ST_SetSRID(ST_MakePoint($1::float8, $2::float8), 4326)::geography AS g) pt
JOIN courier_profiles cp ON ST_DWithin(cp.current_location, pt.g, $6::float8)
LEFT JOIN courier_preferences p ON p.user_id=cp.user_id
CROSS JOIN LATERAL (
  SELECT count(*)::int AS n, bool_and(o.status='in_transit') AS finishing,
    min(o.dest_lat)::float8 AS lat, min(o.dest_lng)::float8 AS lng
  FROM orders o WHERE o.courier_id=cp.user_id AND o.status IN ` + activeStatuses + `) act
CROSS JOIN LATERAL (
  SELECT count(*)::int AS offers, count(*) FILTER (WHERE t.status='expired')::int AS unanswered
  FROM (SELECT status FROM dispatch_offers WHERE courier_id=cp.user_id
    AND status IN ('accepted','declined','expired','released') ORDER BY offered_at DESC LIMIT 20) t) h
WHERE cp.is_online AND cp.kyc_status='approved' AND cp.tier=$3::courier_tier AND cp.user_id<>$4::uuid
  AND cp.location_at > now() - interval '120 seconds'
  -- A lookup per courier: joined, the planner scans all users for each one.
  AND (SELECT u.is_active FROM users u WHERE u.id=cp.user_id)
  AND ST_DWithin(COALESCE(ST_SetSRID(ST_MakePoint(p.pref_origin_lng, p.pref_origin_lat), 4326)::geography, cp.current_location),
    pt.g, COALESCE(p.radius_m, 3000))
  AND (act.n = 0 OR (act.n = 1 AND act.finishing))
  AND NOT EXISTS (SELECT 1 FROM dispatch_offers f WHERE f.courier_id=cp.user_id AND f.status='pending')
  AND NOT EXISTS (SELECT 1 FROM dispatch_offers f WHERE f.order_id=$5::uuid AND f.courier_id=cp.user_id AND f.status<>'shadow')
  -- Cooling down: the last three offers went unanswered, under 10 minutes ago.
  AND NOT EXISTS (SELECT 1 FROM (SELECT status, expires_at FROM dispatch_offers WHERE courier_id=cp.user_id
      AND status IN ('accepted','declined','expired','released') ORDER BY offered_at DESC LIMIT 3) t
    HAVING count(*)=3 AND bool_and(t.status='expired') AND max(t.expires_at) > now() - interval '10 minutes')
ORDER BY ST_Distance(cp.current_location, pt.g), cp.user_id
LIMIT $7`

// Candidates lists, nearest first, who could be offered the order.
func Candidates(ctx context.Context, pool *pgxpool.Pool, o DueOrder, radiusM float64) ([]Candidate, error) {
	rows, err := pool.Query(ctx, candidateSQL, o.PickupLng, o.PickupLat, o.Tier, o.CustomerID, o.ID, radiusM, candidateLimit)
	if err != nil {
		return nil, err
	}
	return pgx.CollectRows(rows, pgx.RowToStructByPos[Candidate])
}

// NewOffer is one decision of the dispatcher. CostParts and Candidates are JSON.
type NewOffer struct {
	OrderID, CourierID string
	ETAS               int
	// ETARawS is the travel time before correction.
	ETARawS    int
	ETASource  string
	DistanceM  int
	Cost       float64
	CostParts  []byte
	Candidates []byte
}

// CreateOffer offers the order to the courier if both are still free.
func CreateOffer(ctx context.Context, pool *pgxpool.Pool, n NewOffer) (id string, expires time.Time, err error) {
	tx, err := pool.Begin(ctx)
	if err != nil {
		return "", expires, err
	}
	defer tx.Rollback(ctx)
	if err := lockCourierTx(ctx, tx, n.CourierID); err != nil {
		return "", expires, err
	}
	o, err := lockOrder(ctx, tx, n.OrderID)
	if err != nil {
		return "", expires, err
	}
	var seconds, round int
	err = tx.QueryRow(ctx, `SELECT c.offer_seconds, d.rounds+1
		FROM dispatch_config c
		JOIN order_dispatch d ON d.order_id=$1 AND d.phase='searching' AND NOT d.shadow AND d.rounds < c.max_rounds
		JOIN courier_profiles cp ON cp.user_id=$2 AND cp.is_online AND cp.kyc_status='approved' AND cp.tier=$3::courier_tier
		  AND cp.location_at > now() - interval '120 seconds'
		JOIN users u ON u.id=cp.user_id AND u.is_active
		WHERE c.mode='on' AND cp.user_id<>$4::uuid
		  AND NOT EXISTS (SELECT 1 FROM orders WHERE courier_id=$2 AND status IN `+activeStatuses+`)
		  AND NOT EXISTS (SELECT 1 FROM dispatch_offers f WHERE f.order_id=$1 AND f.courier_id=$2 AND f.status<>'shadow')`,
		n.OrderID, n.CourierID, o.Tier, o.CustomerID).Scan(&seconds, &round)
	if errors.Is(err, pgx.ErrNoRows) || (err == nil && o.Status != "placed") {
		return "", expires, ErrOfferSkipped
	}
	if err != nil {
		return "", expires, err
	}
	err = tx.QueryRow(ctx, `INSERT INTO dispatch_offers
		(order_id, courier_id, round, status, offered_at, expires_at, eta_s, eta_source, distance_m, cost, cost_parts, candidates, eta_raw_s)
		SELECT $1::uuid, $2::uuid, $3::int, 'pending', t, t + make_interval(secs => $4::int),
		  $5::int, $6::text, $7::int, $8::float8, $9::jsonb, $10::jsonb, $11::int FROM (SELECT clock_timestamp() AS t) now
		RETURNING id::text, expires_at`,
		n.OrderID, n.CourierID, round, seconds, n.ETAS, n.ETASource, n.DistanceM, n.Cost, n.CostParts, n.Candidates, n.ETARawS).Scan(&id, &expires)
	if err != nil {
		return "", expires, err
	}
	if _, err := tx.Exec(ctx, `UPDATE order_dispatch SET rounds=$2, next_attempt_at=$3, hold_courier_id=NULL, updated_at=now()
		WHERE order_id=$1`, n.OrderID, round, expires); err != nil {
		return "", expires, err
	}
	return id, expires, tx.Commit(ctx)
}

// IsConflict reports that a unique index refused a second pending offer.
func IsConflict(err error) bool { return isUniqueViolation(err) }

// onSearch runs change on an order that is still searching, under its lock.
func onSearch(ctx context.Context, pool *pgxpool.Pool, orderID, sql string, args ...any) error {
	tx, err := pool.Begin(ctx)
	if err != nil {
		return err
	}
	defer tx.Rollback(ctx)
	if _, err := tx.Exec(ctx, `SELECT 1 FROM orders WHERE id=$1 FOR UPDATE`, orderID); err != nil {
		return err
	}
	if _, err := tx.Exec(ctx, sql, append([]any{orderID}, args...)...); err != nil {
		return err
	}
	return tx.Commit(ctx)
}

const stillSearching = ` WHERE order_id=$1 AND phase='searching' AND next_attempt_at IS NOT NULL
	AND NOT EXISTS (SELECT 1 FROM dispatch_offers f WHERE f.order_id=$1 AND f.status='pending')`

// OpenOrder ends the search: the order is listed for every suitable courier.
func OpenOrder(ctx context.Context, pool *pgxpool.Pool, orderID, reason string) error {
	return onSearch(ctx, pool, orderID, `UPDATE order_dispatch SET phase='open', opened_at=now(), open_reason=$2,
		next_attempt_at=NULL, hold_courier_id=NULL, updated_at=now()`+stillSearching, reason)
}

// HoldOrder makes the order wait for a courier who is nearly free.
func HoldOrder(ctx context.Context, pool *pgxpool.Pool, orderID, courierID string, seconds int) error {
	return onSearch(ctx, pool, orderID, `UPDATE order_dispatch SET hold_courier_id=$2, held_s=held_s+$3::int,
		next_attempt_at=now() + make_interval(secs => $3::int), updated_at=now()`+stillSearching, courierID, seconds)
}

// RetryOrder looks at the order again after the given seconds.
func RetryOrder(ctx context.Context, pool *pgxpool.Pool, orderID string, seconds int) error {
	return onSearch(ctx, pool, orderID, `UPDATE order_dispatch SET next_attempt_at=now() + make_interval(secs => $2),
		updated_at=now()`+stillSearching, seconds)
}

// RetireSearch drops an order that is no longer waiting for a courier.
func RetireSearch(ctx context.Context, pool *pgxpool.Pool, orderID string) error {
	_, err := pool.Exec(ctx, `UPDATE order_dispatch d SET next_attempt_at=NULL, hold_courier_id=NULL, updated_at=now()
		WHERE d.order_id=$1 AND EXISTS(SELECT 1 FROM orders o WHERE o.id=d.order_id AND o.status<>'placed')`, orderID)
	return err
}

// LogShadow records what would have been offered, and ends the shadow search.
func LogShadow(ctx context.Context, pool *pgxpool.Pool, n NewOffer) error {
	return onSearch(ctx, pool, n.OrderID, `WITH d AS (
		  UPDATE order_dispatch SET phase='open', next_attempt_at=NULL, rounds=rounds+1, updated_at=now()
		  WHERE order_id=$1 AND shadow AND phase='searching' AND next_attempt_at IS NOT NULL RETURNING rounds)
		INSERT INTO dispatch_offers (order_id, courier_id, round, status, expires_at, eta_s, eta_source, distance_m, cost, cost_parts, candidates, eta_raw_s)
		SELECT $1::uuid, $2::uuid, rounds, 'shadow', now(), $3::int, $4::text, $5::int, $6::float8, $7::jsonb, $8::jsonb, $9::int FROM d`,
		n.CourierID, n.ETAS, n.ETASource, n.DistanceM, n.Cost, n.CostParts, n.Candidates, n.ETARawS)
}

// ETAFactors are the learned corrections with enough trips behind them.
func ETAFactors(ctx context.Context, pool *pgxpool.Pool, minSamples int) (map[string]float64, error) {
	rows, err := pool.Query(ctx, `SELECT tier::text, factor FROM dispatch_eta_factor WHERE samples >= $1`, minSamples)
	if err != nil {
		return nil, err
	}
	out := map[string]float64{}
	var tier string
	var f float64
	_, err = pgx.ForEachRow(rows, []any{&tier, &f}, func() error { out[tier] = f; return nil })
	return out, err
}

// PurgeDispatchOffers drops decisions older than 90 days.
func PurgeDispatchOffers(ctx context.Context, pool *pgxpool.Pool) error {
	_, err := pool.Exec(ctx, `DELETE FROM dispatch_offers WHERE offered_at < now() - interval '90 days' AND status <> 'pending'`)
	return err
}

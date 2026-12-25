package db

// Offering orders to one courier at a time (docs/redesign/DISPATCH.md). Every
// change to an order's offers locks the courier first, then the order.

import (
	"context"
	"errors"
	"time"

	"github.com/barrow/api/internal/types"
	"github.com/jackc/pgx/v5"
	"github.com/jackc/pgx/v5/pgxpool"
)

const (
	DispatchOff    = "off"
	DispatchShadow = "shadow"
	DispatchOn     = "on"
)

var (
	// ErrOfferedToOther: the order is being offered to couriers one at a time.
	ErrOfferedToOther = errors.New("order is offered to another courier")
	ErrOfferExpired   = errors.New("offer expired")
	ErrOfferCancelled = errors.New("offer cancelled")
	ErrOfferAccepted  = errors.New("offer already accepted")
	ErrTierMismatch   = errors.New("tier mismatch")
)

// offerGraceSeconds is how long after expires_at an answer is still taken.
const offerGraceSeconds = 2

// lockCourierTx serialises everything that can make a courier busy or give them
// an offer. Always taken before any order row.
func lockCourierTx(ctx context.Context, tx pgx.Tx, courierID string) error {
	_, err := tx.Exec(ctx, `SELECT pg_advisory_xact_lock(hashtextextended('accept:' || $1, 0))`, courierID)
	return err
}

// cancelCourierOffersTx ends the courier's pending offer, when they can no
// longer take it. keepTier spares an offer for an order of that vehicle. The
// caller holds the courier lock.
func cancelCourierOffersTx(ctx context.Context, tx pgx.Tx, courierID, keepTier string) error {
	_, err := tx.Exec(ctx, `
		WITH c AS (
		  UPDATE dispatch_offers f SET status='cancelled', responded_at=clock_timestamp()
		  FROM orders o
		  WHERE f.courier_id=$1 AND f.status='pending' AND o.id=f.order_id
		    AND ($2::text = '' OR o.tier::text <> $2::text)
		  RETURNING f.order_id)
		UPDATE order_dispatch SET next_attempt_at=now(), updated_at=now()
		WHERE order_id IN (SELECT order_id FROM c) AND next_attempt_at IS NOT NULL`, courierID, keepTier)
	return err
}

// cancelOrderOffersTx ends the search for an order that is gone. The caller
// holds the order row.
func cancelOrderOffersTx(ctx context.Context, tx pgx.Tx, orderIDs ...string) error {
	if len(orderIDs) == 0 {
		return nil
	}
	if _, err := tx.Exec(ctx, `UPDATE dispatch_offers SET status='cancelled', responded_at=clock_timestamp()
		WHERE order_id = ANY($1::uuid[]) AND status='pending'`, orderIDs); err != nil {
		return err
	}
	_, err := tx.Exec(ctx, `UPDATE order_dispatch SET next_attempt_at=NULL, hold_courier_id=NULL, updated_at=now()
		WHERE order_id = ANY($1::uuid[]) AND next_attempt_at IS NOT NULL`, orderIDs)
	return err
}

// DispatchStatuses tells the sender how the search for their placed orders is
// going. It is empty unless the mode is on.
func DispatchStatuses(ctx context.Context, pool *pgxpool.Pool, orderIDs []string) (map[string]types.OrderDispatch, error) {
	rows, err := pool.Query(ctx, `
		SELECT o.id::text,
		  CASE WHEN d.phase='searching' AND NOT d.shadow THEN 'searching' ELSE 'open' END,
		  EXISTS(SELECT 1 FROM dispatch_offers f WHERE f.order_id=o.id AND f.status='pending')
		FROM dispatch_config c
		JOIN orders o ON o.id = ANY($1::uuid[]) AND o.status='placed'
		LEFT JOIN order_dispatch d ON d.order_id=o.id
		WHERE c.mode='on'`, orderIDs)
	if err != nil {
		return nil, err
	}
	out := map[string]types.OrderDispatch{}
	var id string
	var s types.OrderDispatch
	_, err = pgx.ForEachRow(rows, []any{&id, &s.Phase, &s.Offered}, func() error {
		out[id] = s
		return nil
	})
	return out, err
}

// DispatchMode is the current mode.
func DispatchMode(ctx context.Context, pool *pgxpool.Pool) (mode string, err error) {
	err = pool.QueryRow(ctx, `SELECT mode FROM dispatch_config`).Scan(&mode)
	return mode, err
}

// CourierOffer is the offer waiting for a courier's answer.
type CourierOffer struct {
	ID        string
	Order     types.Order
	ETAS      int
	ETASource string
	DistanceM int
	OnMyWay   bool
	DestDistM *int
	OfferedAt time.Time
	ExpiresAt time.Time
	Remaining time.Duration
}

// PendingOffer returns the courier's offer while there is time to answer it;
// pgx.ErrNoRows if none.
func PendingOffer(ctx context.Context, pool *pgxpool.Pool, courierID string) (*CourierOffer, error) {
	o := &CourierOffer{}
	var orderID string
	var remaining float64
	err := pool.QueryRow(ctx, `
		SELECT f.id::text, f.order_id::text, COALESCE(f.eta_s,0), COALESCE(f.eta_source,'estimate'), COALESCE(f.distance_m,0),
		  CASE WHEN p.pref_dest_lat IS NULL THEN NULL ELSE ST_Distance(
		    ST_MakePoint(o.dest_lng, o.dest_lat)::geography, ST_MakePoint(p.pref_dest_lng, p.pref_dest_lat)::geography)::int END,
		  f.offered_at, f.expires_at, EXTRACT(EPOCH FROM f.expires_at - clock_timestamp())::float8
		FROM dispatch_offers f
		JOIN dispatch_config c ON c.mode='on'
		JOIN orders o ON o.id=f.order_id AND o.status='placed'
		LEFT JOIN courier_preferences p ON p.user_id=f.courier_id
		WHERE f.courier_id=$1 AND f.status='pending' AND f.expires_at > clock_timestamp()`, courierID).
		Scan(&o.ID, &orderID, &o.ETAS, &o.ETASource, &o.DistanceM, &o.DestDistM, &o.OfferedAt, &o.ExpiresAt, &remaining)
	if err != nil {
		return nil, err
	}
	order, err := GetOrder(ctx, pool, orderID)
	if err != nil {
		return nil, err
	}
	o.Order = *order
	o.OnMyWay = o.DestDistM != nil && *o.DestDistM <= 2000
	o.Remaining = time.Duration(remaining * float64(time.Second))
	return o, nil
}

type offerRow struct {
	orderID, status string
	late            bool
}

// lockOfferTx locks courier, order and offer, in that order. pgx.ErrNoRows
// covers an offer that is not this courier's.
func lockOfferTx(ctx context.Context, tx pgx.Tx, offerID, courierID string) (*types.Order, offerRow, error) {
	var r offerRow
	if err := lockCourierTx(ctx, tx, courierID); err != nil {
		return nil, r, err
	}
	if err := tx.QueryRow(ctx, `SELECT order_id::text FROM dispatch_offers WHERE id=$1 AND courier_id=$2 AND status<>'shadow'`,
		offerID, courierID).Scan(&r.orderID); err != nil {
		return nil, r, err
	}
	o, err := lockOrder(ctx, tx, r.orderID)
	if err != nil {
		return nil, r, err
	}
	err = tx.QueryRow(ctx, `SELECT status, expires_at + make_interval(secs => $2) <= clock_timestamp()
		FROM dispatch_offers WHERE id=$1 FOR UPDATE`, offerID, offerGraceSeconds).Scan(&r.status, &r.late)
	return o, r, err
}

// endOfferTx gives a pending offer its final state and lets the search go on.
func endOfferTx(ctx context.Context, tx pgx.Tx, offerID, orderID, status string) error {
	if _, err := tx.Exec(ctx, `UPDATE dispatch_offers SET status=$2,
		responded_at=CASE WHEN $2 = 'expired' THEN NULL ELSE clock_timestamp() END
		WHERE id=$1 AND status='pending'`, offerID, status); err != nil {
		return err
	}
	_, err := tx.Exec(ctx, `UPDATE order_dispatch SET next_attempt_at=now(), updated_at=now()
		WHERE order_id=$1 AND next_attempt_at IS NOT NULL`, orderID)
	return err
}

// AcceptOffer assigns the offered order to the courier. repeated means it had
// already been accepted, so nothing changed.
func AcceptOffer(ctx context.Context, pool *pgxpool.Pool, offerID, courierID string) (order *types.Order, repeated bool, err error) {
	tx, err := pool.Begin(ctx)
	if err != nil {
		return nil, false, err
	}
	defer tx.Rollback(ctx)
	o, r, err := lockOfferTx(ctx, tx, offerID, courierID)
	if err != nil {
		return nil, false, err
	}
	switch r.status {
	case "accepted":
		return o, true, nil
	case "expired":
		return nil, false, ErrOfferExpired
	case "pending":
	default:
		return nil, false, ErrOfferCancelled
	}
	// The refusals below still record the offer's final state.
	refuse := func(status string, reason error) (*types.Order, bool, error) {
		if err := endOfferTx(ctx, tx, offerID, o.ID, status); err != nil {
			return nil, false, err
		}
		if err := tx.Commit(ctx); err != nil {
			return nil, false, err
		}
		return nil, false, reason
	}
	if r.late {
		return refuse("expired", ErrOfferExpired)
	}
	var mode, tier string
	var busy bool
	if err := tx.QueryRow(ctx, `SELECT c.mode,
		COALESCE((SELECT tier::text FROM courier_profiles WHERE user_id=$1), ''),
		EXISTS(SELECT 1 FROM orders WHERE courier_id=$1 AND status IN `+activeStatuses+`)
		FROM dispatch_config c`, courierID).Scan(&mode, &tier, &busy); err != nil {
		return nil, false, err
	}
	switch {
	case mode != DispatchOn || o.Status != "placed" || o.CustomerID == courierID:
		return refuse("cancelled", ErrOfferCancelled)
	case busy:
		return refuse("cancelled", ErrCourierBusy)
	case tier != o.Tier:
		return refuse("cancelled", ErrTierMismatch)
	}
	if err := assignOrderTx(ctx, tx, o.ID, courierID); err != nil {
		return nil, false, err
	}
	return o, false, tx.Commit(ctx)
}

const activeStatuses = `('matched','picked_up','weight_dispute_pending','in_transit')`

// assignOrderTx gives a placed order to a courier and ends every offer that
// this settles: the courier's own becomes accepted, others are cancelled. The
// caller holds the courier lock and the order row.
func assignOrderTx(ctx context.Context, tx pgx.Tx, orderID, courierID string) error {
	tag, err := tx.Exec(ctx, `UPDATE orders SET courier_id=$1, status='matched', matched_at=now(), updated_at=now()
		WHERE id=$2 AND status='placed'`, courierID, orderID)
	if err != nil {
		return err
	}
	if tag.RowsAffected() == 0 {
		return pgx.ErrNoRows
	}
	if _, err := tx.Exec(ctx, `UPDATE dispatch_offers SET status='accepted', responded_at=clock_timestamp()
		WHERE order_id=$1 AND courier_id=$2 AND status='pending'`, orderID, courierID); err != nil {
		return err
	}
	// A busy courier cannot hold an offer for another order.
	if err := cancelCourierOffersTx(ctx, tx, courierID, ""); err != nil {
		return err
	}
	return cancelOrderOffersTx(ctx, tx, orderID)
}

// DeclineOffer records a refusal. Repeating it, or answering too late, is fine.
func DeclineOffer(ctx context.Context, pool *pgxpool.Pool, offerID, courierID string) error {
	tx, err := pool.Begin(ctx)
	if err != nil {
		return err
	}
	defer tx.Rollback(ctx)
	o, r, err := lockOfferTx(ctx, tx, offerID, courierID)
	if err != nil {
		return err
	}
	switch r.status {
	case "accepted":
		return ErrOfferAccepted
	case "pending":
	default:
		return nil
	}
	status := "declined"
	if r.late {
		status = "expired"
	}
	if err := endOfferTx(ctx, tx, offerID, o.ID, status); err != nil {
		return err
	}
	return tx.Commit(ctx)
}

// CourierCancelOrder is the assigned courier giving an order up. In mode on and
// before pickup the order goes back into the search (released); otherwise it is
// cancelled as before. pgx.ErrNoRows: it is no longer theirs or cannot end.
func CourierCancelOrder(ctx context.Context, pool *pgxpool.Pool, orderID, courierID, reason string) (order *types.Order, released bool, err error) {
	tx, err := pool.Begin(ctx)
	if err != nil {
		return nil, false, err
	}
	defer tx.Rollback(ctx)
	if err := lockCourierTx(ctx, tx, courierID); err != nil {
		return nil, false, err
	}
	o, err := lockOrder(ctx, tx, orderID)
	if err != nil {
		return nil, false, err
	}
	if o.CourierID == nil || *o.CourierID != courierID {
		return nil, false, pgx.ErrNoRows
	}
	var mode string
	if err := tx.QueryRow(ctx, `SELECT mode FROM dispatch_config`).Scan(&mode); err != nil {
		return nil, false, err
	}
	if mode != DispatchOn || o.Status != "matched" || o.CustomerID == courierID {
		if err := cancelOrderTx(ctx, tx, o, reason); err != nil {
			return nil, false, err
		}
		return o, false, tx.Commit(ctx)
	}
	if err := releaseOrderTx(ctx, tx, o, courierID); err != nil {
		return nil, false, err
	}
	return o, true, tx.Commit(ctx)
}

// releaseOrderTx puts a matched order back into the search. Money already
// collected stays on the order.
func releaseOrderTx(ctx context.Context, tx pgx.Tx, o *types.Order, courierID string) error {
	if _, err := tx.Exec(ctx, `UPDATE orders SET status='placed', courier_id=NULL, matched_at=NULL, updated_at=now()
		WHERE id=$1`, o.ID); err != nil {
		return err
	}
	// As on cancel, a payment still at the gateway is voided. One whose answer
	// was lost may have taken money, so it is left for the payment check.
	if _, err := tx.Exec(ctx, `UPDATE payments SET status='cancelled'
		WHERE order_id=$1 AND status='pending' AND unknown_since IS NULL`, o.ID); err != nil {
		return err
	}
	tag, err := tx.Exec(ctx, `UPDATE dispatch_offers SET status='released', responded_at=COALESCE(responded_at, clock_timestamp())
		WHERE order_id=$1 AND courier_id=$2 AND status='accepted'`, o.ID, courierID)
	if err != nil {
		return err
	}
	// Taken from the open list: the row keeps this courier from being asked.
	if tag.RowsAffected() == 0 {
		if _, err := tx.Exec(ctx, `INSERT INTO dispatch_offers (order_id, courier_id, status, offered_at, expires_at, responded_at)
			VALUES ($1,$2,'released',clock_timestamp(),clock_timestamp(),clock_timestamp())`, o.ID, courierID); err != nil {
			return err
		}
	}
	_, err = tx.Exec(ctx, `INSERT INTO order_dispatch (order_id, next_attempt_at, search_started_at, released_at)
		VALUES ($1, now(), now(), now())
		ON CONFLICT (order_id) DO UPDATE SET phase='searching', shadow=false, rounds=0, held_s=0, hold_courier_id=NULL,
		  next_attempt_at=now(), search_started_at=now(), released_at=now(), opened_at=NULL, open_reason=NULL, updated_at=now()`, o.ID)
	return err
}

package db

import (
	"context"

	"github.com/jackc/pgx/v5"
	"github.com/jackc/pgx/v5/pgxpool"
)

type Spread struct {
	Count  int      `json:"count"`
	Median *float64 `json:"median"`
	P90    *float64 `json:"p90"`
}

// DispatchMetrics are counts over the last Hours. Shadow decisions are only in
// Offers, under "shadow". Null means there is nothing to measure.
type DispatchMetrics struct {
	Hours         int            `json:"hours"`
	Mode          string         `json:"mode"`
	Offers        map[string]int `json:"offers"`
	AnswerSeconds Spread         `json:"answerSeconds"`
	// Trips that were offered, accepted and picked up.
	PromisedETASeconds Spread         `json:"promisedEtaSeconds"`
	ActualETASeconds   Spread         `json:"actualEtaSeconds"`
	Opened             map[string]int `json:"opened"`
	// Orders of the search that have no courier: still waiting, or given up.
	WaitingWithoutCourier   int `json:"waitingWithoutCourier"`
	CancelledWithoutCourier int `json:"cancelledWithoutCourier"`
	// Couriers switched on now, and those of them whose position is over 120 s old.
	OnlineCouriers int `json:"onlineCouriers"`
	OldPositions   int `json:"oldPositions"`
}

func GetDispatchMetrics(ctx context.Context, pool *pgxpool.Pool, hours int) (*DispatchMetrics, error) {
	m := &DispatchMetrics{Hours: hours, Offers: map[string]int{}, Opened: map[string]int{}}
	const since = ` >= now() - make_interval(hours => $1)`
	counts := func(into map[string]int, sql string) error {
		rows, err := pool.Query(ctx, sql, hours)
		if err != nil {
			return err
		}
		var key string
		var n int
		_, err = pgx.ForEachRow(rows, []any{&key, &n}, func() error { into[key] = n; return nil })
		return err
	}
	if err := counts(m.Offers, `SELECT status, count(*)::int FROM dispatch_offers WHERE offered_at`+since+` GROUP BY status`); err != nil {
		return nil, err
	}
	if err := counts(m.Opened, `SELECT COALESCE(open_reason,''), count(*)::int FROM order_dispatch
		WHERE opened_at`+since+` AND NOT shadow GROUP BY 1`); err != nil {
		return nil, err
	}
	spread := func(into *Spread, sql string) error {
		return pool.QueryRow(ctx, `SELECT count(v)::int,
			percentile_cont(0.5) WITHIN GROUP (ORDER BY v), percentile_cont(0.9) WITHIN GROUP (ORDER BY v)
			FROM (`+sql+`) t(v)`, hours).Scan(&into.Count, &into.Median, &into.P90)
	}
	if err := spread(&m.AnswerSeconds, `SELECT EXTRACT(EPOCH FROM responded_at - offered_at)::float8 FROM dispatch_offers
		WHERE offered_at`+since+` AND status IN ('accepted','declined')`); err != nil {
		return nil, err
	}
	const trips = ` FROM dispatch_offers f JOIN orders o ON o.id=f.order_id AND o.courier_id=f.courier_id
		WHERE f.status='accepted' AND f.eta_s IS NOT NULL AND o.picked_up_at IS NOT NULL AND f.offered_at`
	if err := spread(&m.PromisedETASeconds, `SELECT f.eta_s::float8`+trips+since); err != nil {
		return nil, err
	}
	if err := spread(&m.ActualETASeconds, `SELECT EXTRACT(EPOCH FROM o.picked_up_at - f.responded_at)::float8`+trips+since); err != nil {
		return nil, err
	}
	err := pool.QueryRow(ctx, `SELECT
		(SELECT mode FROM dispatch_config),
		count(*) FILTER (WHERE o.status='placed')::int,
		count(*) FILTER (WHERE o.status='cancelled')::int,
		(SELECT count(*)::int FROM courier_profiles WHERE is_online AND last_seen_at > now() - interval '`+PresenceWindow+`'),
		(SELECT count(*)::int FROM courier_profiles WHERE is_online AND last_seen_at > now() - interval '`+PresenceWindow+`'
		   AND (location_at IS NULL OR location_at < now() - interval '120 seconds'))
		FROM order_dispatch d JOIN orders o ON o.id=d.order_id AND o.courier_id IS NULL
		WHERE d.created_at`+since+` AND NOT d.shadow`, hours).
		Scan(&m.Mode, &m.WaitingWithoutCourier, &m.CancelledWithoutCourier, &m.OnlineCouriers, &m.OldPositions)
	return m, err
}

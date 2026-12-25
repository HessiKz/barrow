package db

// The nightly learning, from our own trips only.

import (
	"context"
	"time"

	"github.com/barrow/api/internal/dispatch"
	"github.com/jackc/pgx/v5"
	"github.com/jackc/pgx/v5/pgxpool"
)

const (
	// Newest offered trips per vehicle behind the correction factor.
	factorTrips = 200
	// Longest wait counted as idle time; a longer gap means the courier left.
	maxIdle       = 4 * time.Hour
	valueDays     = 90
	valueMaxTrips = 20000
	valueBound    = 1e8 // toman
)

// ClaimNightlyLearning is true once per night (after 03:00 in Tehran), for one
// process only. Nothing is learned while the mode is off.
func ClaimNightlyLearning(ctx context.Context, pool *pgxpool.Pool) (bool, error) {
	tag, err := pool.Exec(ctx, `UPDATE dispatch_config SET learned_at=now() WHERE mode <> 'off' AND (learned_at IS NULL
		OR learned_at < (date_trunc('day', (now() AT TIME ZONE 'Asia/Tehran') - interval '3 hours') + interval '3 hours') AT TIME ZONE 'Asia/Tehran')`)
	return tag.RowsAffected() == 1, err
}

// LearnDispatch recomputes the travel time corrections and the value table.
func LearnDispatch(ctx context.Context, pool *pgxpool.Pool) error {
	if err := learnFactors(ctx, pool); err != nil {
		return err
	}
	return learnValues(ctx, pool)
}

func learnFactors(ctx context.Context, pool *pgxpool.Pool) error {
	for _, tier := range []string{"on_foot", "two_wheel", "hand_cart", "four_wheel"} {
		rows, err := pool.Query(ctx, `SELECT EXTRACT(EPOCH FROM o.picked_up_at - f.responded_at)::float8, f.eta_raw_s::float8
			FROM dispatch_offers f JOIN orders o ON o.id=f.order_id AND o.courier_id=f.courier_id
			WHERE f.status='accepted' AND o.tier=$1::courier_tier AND o.picked_up_at IS NOT NULL
			  AND f.responded_at IS NOT NULL AND f.eta_raw_s IS NOT NULL
			ORDER BY f.offered_at DESC LIMIT $2`, tier, factorTrips)
		if err != nil {
			return err
		}
		trips, err := pgx.CollectRows(rows, pgx.RowToStructByPos[dispatch.Trip])
		if err != nil {
			return err
		}
		for i, j := 0, len(trips)-1; i < j; i, j = i+1, j-1 {
			trips[i], trips[j] = trips[j], trips[i]
		}
		factor, samples := dispatch.CorrectionFactor(trips)
		if _, err := pool.Exec(ctx, `INSERT INTO dispatch_eta_factor (tier, factor, samples) VALUES ($1::courier_tier,$2,$3)
			ON CONFLICT (tier) DO UPDATE SET factor=EXCLUDED.factor, samples=EXCLUDED.samples, updated_at=now()`,
			tier, factor, samples); err != nil {
			return err
		}
	}
	return nil
}

func learnValues(ctx context.Context, pool *pgxpool.Pool) error {
	rows, err := pool.Query(ctx, `SELECT courier_id::text, origin_lat::float8, origin_lng::float8, dest_lat::float8, dest_lng::float8,
		matched_at, delivered_at, COALESCE(courier_payout, 0)::float8
		FROM (SELECT * FROM orders WHERE status IN ('delivered','paid','closed') AND courier_id IS NOT NULL
		  AND matched_at IS NOT NULL AND delivered_at > now() - make_interval(days => $1)
		  ORDER BY delivered_at DESC LIMIT $2) t
		ORDER BY courier_id, matched_at`, valueDays, valueMaxTrips)
	if err != nil {
		return err
	}
	var transitions []dispatch.Transition
	var courier, last string
	var from, to, lastTo dispatch.Point
	var matched, delivered, lastDelivered time.Time
	var reward float64
	_, err = pgx.ForEachRow(rows, []any{&courier, &from.Lat, &from.Lng, &to.Lat, &to.Lng, &matched, &delivered, &reward}, func() error {
		if idle := matched.Sub(lastDelivered); courier == last && idle > 0 && idle <= maxIdle {
			transitions = append(transitions, dispatch.Transition{From: lastTo, To: lastTo, Start: lastDelivered, DurationS: idle.Seconds()})
		}
		transitions = append(transitions, dispatch.Transition{From: from, To: to, Start: matched,
			DurationS: delivered.Sub(matched).Seconds(), Reward: reward})
		last, lastTo, lastDelivered = courier, to, delivered
		return nil
	})
	if err != nil {
		return err
	}
	table := dispatch.LearnValues(transitions, valueBound)
	tx, err := pool.Begin(ctx)
	if err != nil {
		return err
	}
	defer tx.Rollback(ctx)
	if _, err := tx.Exec(ctx, `DELETE FROM dispatch_values`); err != nil {
		return err
	}
	cells := make([][]any, 0, len(table))
	for k, e := range table {
		cells = append(cells, []any{k.Cell, k.Bucket, e.Value, e.Samples})
	}
	if _, err := tx.CopyFrom(ctx, pgx.Identifier{"dispatch_values"}, []string{"cell", "hour_bucket", "value", "samples"},
		pgx.CopyFromRows(cells)); err != nil {
		return err
	}
	return tx.Commit(ctx)
}

// DispatchValues is the learned value table.
func DispatchValues(ctx context.Context, pool *pgxpool.Pool) (dispatch.ValueTable, error) {
	rows, err := pool.Query(ctx, `SELECT cell, hour_bucket, value, samples FROM dispatch_values`)
	if err != nil {
		return nil, err
	}
	table := dispatch.ValueTable{}
	var k dispatch.ValueKey
	var e dispatch.ValueEntry
	_, err = pgx.ForEachRow(rows, []any{&k.Cell, &k.Bucket, &e.Value, &e.Samples}, func() error {
		table[k] = e
		return nil
	})
	return table, err
}

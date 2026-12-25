package db

import (
	"context"

	"github.com/jackc/pgx/v5/pgxpool"
)

const maxDevicesPerUser = 10

type PushSubscription struct {
	UserID, Endpoint, P256dh, Auth string
}

// SavePushSubscription registers one device. A device that logs into another
// account moves with it; only the newest devices are kept.
func SavePushSubscription(ctx context.Context, pool *pgxpool.Pool, s PushSubscription) error {
	tx, err := pool.Begin(ctx)
	if err != nil {
		return err
	}
	defer tx.Rollback(ctx)
	if _, err := tx.Exec(ctx, `INSERT INTO push_subscriptions (user_id, endpoint, p256dh, auth, updated_at)
		VALUES ($1,$2,$3,$4,now())
		ON CONFLICT (endpoint) DO UPDATE SET user_id=$1, p256dh=$3, auth=$4, updated_at=now()`,
		s.UserID, s.Endpoint, s.P256dh, s.Auth); err != nil {
		return err
	}
	if _, err := tx.Exec(ctx, `DELETE FROM push_subscriptions WHERE user_id=$1 AND endpoint NOT IN (
		SELECT endpoint FROM push_subscriptions WHERE user_id=$1 ORDER BY updated_at DESC LIMIT $2)`,
		s.UserID, maxDevicesPerUser); err != nil {
		return err
	}
	return tx.Commit(ctx)
}

func DeletePushSubscription(ctx context.Context, pool *pgxpool.Pool, userID, endpoint string) error {
	_, err := pool.Exec(ctx, `DELETE FROM push_subscriptions WHERE user_id=$1 AND endpoint=$2`, userID, endpoint)
	return err
}

func DropPushEndpoint(ctx context.Context, pool *pgxpool.Pool, endpoint string) error {
	_, err := pool.Exec(ctx, `DELETE FROM push_subscriptions WHERE endpoint=$1`, endpoint)
	return err
}

// PushTargets lists the devices of the given active users.
func PushTargets(ctx context.Context, pool *pgxpool.Pool, userIDs []string) ([]PushSubscription, error) {
	return queryPush(ctx, pool, `SELECT s.user_id::text, s.endpoint, s.p256dh, s.auth FROM push_subscriptions s
		JOIN users u ON u.id=s.user_id WHERE u.is_active AND s.user_id = ANY($1::uuid[])`, userIDs)
}

// PushAudience lists devices for a broadcast: customers, couriers or all.
func PushAudience(ctx context.Context, pool *pgxpool.Pool, audience string) ([]PushSubscription, error) {
	return queryPush(ctx, pool, `SELECT s.user_id::text, s.endpoint, s.p256dh, s.auth FROM push_subscriptions s
		JOIN users u ON u.id=s.user_id
		WHERE u.is_active AND ($1 = 'all' OR ($1 = 'customers' AND u.role='customer') OR ($1 = 'couriers' AND u.role='courier'))`, audience)
}

func queryPush(ctx context.Context, pool *pgxpool.Pool, sql string, arg any) ([]PushSubscription, error) {
	rows, err := pool.Query(ctx, sql, arg)
	if err != nil {
		return nil, err
	}
	defer rows.Close()
	out := []PushSubscription{}
	for rows.Next() {
		var s PushSubscription
		if err := rows.Scan(&s.UserID, &s.Endpoint, &s.P256dh, &s.Auth); err != nil {
			return nil, err
		}
		out = append(out, s)
	}
	return out, rows.Err()
}

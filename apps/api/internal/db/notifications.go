package db

import (
	"context"

	"github.com/jackc/pgx/v5/pgxpool"
)

func CreateNotification(ctx context.Context, pool *pgxpool.Pool, category, audience, title, message, sentBy string) error {
	_, err := pool.Exec(ctx,
		`INSERT INTO notifications (category, target_audience, title, message, sent_by)
		 VALUES ($1,$2,$3,$4,$5)`, category, audience, title, message, sentBy)
	return err
}

func FanoutNotification(ctx context.Context, pool *pgxpool.Pool, notificationID string, userIDs []string) error {
	for _, uid := range userIDs {
		_, err := pool.Exec(ctx,
			`INSERT INTO user_notifications (notification_id, user_id) VALUES ($1,$2)`,
			notificationID, uid)
		if err != nil {
			return err
		}
	}
	return nil
}

// CreateNotificationForUser inserts an operational notification and delivers
// it to exactly one user. Both inserts run in one transaction so a failed
// delivery cannot leave an orphaned notification row.
func CreateNotificationForUser(ctx context.Context, pool *pgxpool.Pool, category, title, message, sentBy, userID string) error {
	tx, err := pool.Begin(ctx)
	if err != nil {
		return err
	}
	defer tx.Rollback(ctx)

	var id string
	err = tx.QueryRow(ctx,
		`INSERT INTO notifications (category, target_audience, title, message, sent_by)
		 VALUES ($1,$2,$3,$4,$5) RETURNING id`,
		category, "couriers", title, message, sentBy).Scan(&id)
	if err != nil {
		return err
	}
	_, err = tx.Exec(ctx,
		`INSERT INTO user_notifications (notification_id, user_id) VALUES ($1,$2)`, id, userID)
	if err != nil {
		return err
	}
	return tx.Commit(ctx)
}

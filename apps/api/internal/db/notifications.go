package db

import (
	"context"
	"time"

	"github.com/jackc/pgx/v5"
	"github.com/jackc/pgx/v5/pgxpool"
)

// NotificationLink is where a notification leads; empty fields are stored null.
type NotificationLink struct {
	OrderID, TicketID, URL string
}

// CreateNotificationForUser inserts an operational notification and delivers
// it to exactly one user. Both inserts run in one transaction so a failed
// delivery cannot leave an orphaned notification row.
func CreateNotificationForUser(ctx context.Context, pool *pgxpool.Pool, category, title, message, sentBy, userID string, link NotificationLink) error {
	tx, err := pool.Begin(ctx)
	if err != nil {
		return err
	}
	defer tx.Rollback(ctx)

	var id string
	err = tx.QueryRow(ctx,
		`INSERT INTO notifications (category, target_audience, title, message, sent_by, order_id, ticket_id, link_url)
		 VALUES ($1, (SELECT CASE WHEN role='courier' THEN 'couriers' ELSE 'customers' END::target_audience FROM users WHERE id=$5), $2,$3,$4,
		         NULLIF($6,'')::uuid, NULLIF($7,'')::uuid, NULLIF($8,''))
		 RETURNING id`,
		category, title, message, sentBy, userID, link.OrderID, link.TicketID, link.URL).Scan(&id)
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

// ListUserNotifications returns a page of a user's notifications, newest first.
func ListUserNotifications(ctx context.Context, pool *pgxpool.Pool, userID string, limit, offset int) ([]UserNotice, error) {
	rows, err := pool.Query(ctx, `SELECT n.id, n.category::text, n.title, n.message, n.sent_at, COALESCE(un.is_read, false),
			n.order_id::text, n.ticket_id::text, n.link_url
		 FROM user_notifications un JOIN notifications n ON n.id=un.notification_id
		 WHERE un.user_id=$1 ORDER BY n.sent_at DESC, n.id LIMIT $2 OFFSET $3`, userID, limit, offset)
	if err != nil {
		return nil, err
	}
	defer rows.Close()
	out := []UserNotice{}
	for rows.Next() {
		var n UserNotice
		if err := rows.Scan(&n.ID, &n.Category, &n.Title, &n.Message, &n.CreatedAt, &n.IsRead, &n.OrderID, &n.TicketID, &n.URL); err != nil {
			return nil, err
		}
		out = append(out, n)
	}
	return out, rows.Err()
}

// CountUserNotifications returns how many a user has, and how many are unread.
func CountUserNotifications(ctx context.Context, pool *pgxpool.Pool, userID string) (total, unread int, err error) {
	err = pool.QueryRow(ctx, `SELECT count(*), count(*) FILTER (WHERE NOT COALESCE(is_read, false))
		FROM user_notifications WHERE user_id=$1`, userID).Scan(&total, &unread)
	return
}

// MarkNotificationRead marks the user's own copy; pgx.ErrNoRows if there is none.
func MarkNotificationRead(ctx context.Context, pool *pgxpool.Pool, userID, notificationID string) error {
	tag, err := pool.Exec(ctx, `UPDATE user_notifications SET is_read=true, read_at=COALESCE(read_at, now())
		WHERE user_id=$1 AND notification_id::text=$2`, userID, notificationID)
	if err == nil && tag.RowsAffected() == 0 {
		return pgx.ErrNoRows
	}
	return err
}

func MarkAllNotificationsRead(ctx context.Context, pool *pgxpool.Pool, userID string) (int64, error) {
	tag, err := pool.Exec(ctx, `UPDATE user_notifications SET is_read=true, read_at=now()
		WHERE user_id=$1 AND NOT COALESCE(is_read, false)`, userID)
	return tag.RowsAffected(), err
}

type UserNotice struct {
	ID        string    `json:"id"`
	Category  string    `json:"category"`
	Title     string    `json:"title"`
	Message   string    `json:"message"`
	CreatedAt time.Time `json:"createdAt"`
	IsRead    bool      `json:"isRead"`
	OrderID   *string   `json:"orderId"`
	TicketID  *string   `json:"ticketId"`
	URL       *string   `json:"url"`
}

package db

import (
	"context"

	"github.com/jackc/pgx/v5/pgxpool"
)

func CreateTicket(ctx context.Context, pool *pgxpool.Pool, userID, subject, message string) (string, error) {
	var ticketID string
	err := pool.QueryRow(ctx,
		`INSERT INTO support_tickets (user_id, subject) VALUES ($1,$2) RETURNING id`,
		userID, subject).Scan(&ticketID)
	if err != nil {
		return "", err
	}
	_, err = pool.Exec(ctx,
		`INSERT INTO ticket_messages (ticket_id, sender_id, sender_role, message) VALUES ($1,$2,'user',$3)`,
		ticketID, userID, message)
	if err != nil {
		return "", err
	}
	return ticketID, nil
}

func AddTicketMessage(ctx context.Context, pool *pgxpool.Pool, ticketID, senderID, role, message string) error {
	_, err := pool.Exec(ctx,
		`INSERT INTO ticket_messages (ticket_id, sender_id, sender_role, message) VALUES ($1,$2,$3,$4)`,
		ticketID, senderID, role, message)
	return err
}

func UpdateTicketStatus(ctx context.Context, pool *pgxpool.Pool, ticketID, status string) error {
	_, err := pool.Exec(ctx,
		`UPDATE support_tickets SET status=$1, updated_at=now() WHERE id=$2`, status, ticketID)
	return err
}

package db

import (
	"context"
	"encoding/json"
	"errors"
	"strings"

	"github.com/jackc/pgx/v5"
	"github.com/jackc/pgx/v5/pgxpool"
)

var (
	ErrTicketClosed = errors.New("ticket closed")
	ErrPhoneTaken   = errors.New("این شماره قبلاً ثبت شده")
)

func insertTicket(ctx context.Context, tx pgx.Tx, userID, subject, message, kind string, payload []byte) (string, error) {
	var id string
	var raw any
	if len(payload) > 0 {
		raw = string(payload)
	}
	if err := tx.QueryRow(ctx,
		`INSERT INTO support_tickets (user_id, subject, kind, payload) VALUES ($1,$2,$3,$4::jsonb) RETURNING id`,
		userID, subject, kind, raw).Scan(&id); err != nil {
		return "", err
	}
	_, err := tx.Exec(ctx,
		`INSERT INTO ticket_messages (ticket_id, sender_id, sender_role, message) VALUES ($1,$2,'user',$3)`,
		id, userID, message)
	return id, err
}

func CreateTicketKind(ctx context.Context, pool *pgxpool.Pool, userID, subject, message, kind string, payload []byte) (string, error) {
	if strings.TrimSpace(kind) == "" {
		kind = "support"
	}
	tx, err := pool.Begin(ctx)
	if err != nil {
		return "", err
	}
	defer tx.Rollback(ctx)
	id, err := insertTicket(ctx, tx, userID, subject, message, kind, payload)
	if err != nil {
		return "", err
	}
	return id, tx.Commit(ctx)
}

func AddTicketMessage(ctx context.Context, pool *pgxpool.Pool, ticketID, senderID, role, message string) error {
	_, err := pool.Exec(ctx,
		`INSERT INTO ticket_messages (ticket_id, sender_id, sender_role, message) VALUES ($1,$2,$3,$4)`,
		ticketID, senderID, role, message)
	return err
}

// UpdateTicketStatus sets the status and reports the owner and what it was.
func UpdateTicketStatus(ctx context.Context, pool *pgxpool.Pool, ticketID, status string) (ownerID, previous string, err error) {
	err = pool.QueryRow(ctx, `UPDATE support_tickets t SET status=$1, updated_at=now()
		FROM (SELECT id, status::text AS was FROM support_tickets WHERE id=$2 FOR UPDATE) o
		WHERE t.id=o.id RETURNING t.user_id::text, o.was`, status, ticketID).Scan(&ownerID, &previous)
	return ownerID, previous, err
}

// TicketOrderID is the order a ticket is about, or "".
func TicketOrderID(ctx context.Context, pool *pgxpool.Pool, ticketID string) (id string, err error) {
	err = pool.QueryRow(ctx, `SELECT COALESCE((SELECT o.id::text FROM orders o WHERE o.id::text = t.payload->>'orderId'), '')
		FROM support_tickets t WHERE t.id=$1`, ticketID).Scan(&id)
	return id, err
}

// RefundTicketID is the newest refund ticket of an order.
func RefundTicketID(ctx context.Context, pool *pgxpool.Pool, orderID string) (id string, err error) {
	err = pool.QueryRow(ctx, `SELECT id::text FROM support_tickets
		WHERE kind='refund' AND payload->>'orderId'=$1 ORDER BY created_at DESC LIMIT 1`, orderID).Scan(&id)
	return id, err
}

// ResolveTicket carries out the action behind a phone_change, payout or refund
// ticket and closes it, atomically. A ticket is resolved at most once.
func ResolveTicket(ctx context.Context, pool *pgxpool.Pool, ticketID, adminID string,
	normalizePhone func(string) string) (kind, userID string, err error) {
	tx, err := pool.Begin(ctx)
	if err != nil {
		return "", "", err
	}
	defer tx.Rollback(ctx)
	var raw []byte
	var status string
	if err := tx.QueryRow(ctx, `SELECT COALESCE(kind,'support'), payload, user_id::text, status::text
		FROM support_tickets WHERE id=$1 FOR UPDATE`, ticketID).Scan(&kind, &raw, &userID, &status); err != nil {
		return "", "", err
	}
	if status == "closed" {
		return kind, userID, ErrTicketClosed
	}
	var p struct {
		NewPhone string `json:"newPhone"`
		Amount   int    `json:"amount"`
		OrderID  string `json:"orderId"`
	}
	if len(raw) > 0 {
		if err := json.Unmarshal(raw, &p); err != nil {
			return kind, userID, errors.New("اطلاعات تیکت نامعتبر است")
		}
	}
	var done bool
	if err := tx.QueryRow(ctx, `SELECT COALESCE(payload ? 'resolvedAt', false)
		OR EXISTS(SELECT 1 FROM wallet_transactions WHERE reference_id='payout:' || $1)
		FROM support_tickets WHERE id=$1::uuid`, ticketID).Scan(&done); err != nil {
		return kind, userID, err
	}
	if done {
		return kind, userID, ErrTicketClosed
	}
	var note string
	switch kind {
	case "phone_change":
		phone := normalizePhone(p.NewPhone)
		if phone == "" {
			return kind, userID, errors.New("شماره جدید نامعتبر است")
		}
		tag, err := tx.Exec(ctx, `UPDATE users SET phone=$1, phone_verified=true
			WHERE id=$2 AND NOT EXISTS (SELECT 1 FROM users WHERE phone=$1 AND id<>$2)`, phone, userID)
		if err != nil {
			return kind, userID, err
		}
		if tag.RowsAffected() == 0 {
			return kind, userID, ErrPhoneTaken
		}
		note = "شماره موبایل به " + phone + " تغییر کرد."
	case "payout":
		if p.Amount < moneyStep {
			return kind, userID, errors.New("مبلغ تسویه نامعتبر است")
		}
		_, balance, err := getWallet(ctx, tx, userID)
		if err != nil {
			return kind, userID, err
		}
		if err := tx.QueryRow(ctx, `SELECT balance::int FROM wallets WHERE user_id=$1 FOR UPDATE`, userID).Scan(&balance); err != nil {
			return kind, userID, err
		}
		if balance < p.Amount {
			return kind, userID, ErrInsufficientWallet
		}
		if err := moveWallet(ctx, tx, userID, -p.Amount, "تسویه حساب سفیر", "payout:"+ticketID, ""); err != nil {
			return kind, userID, err
		}
		note = "تسویه انجام شد."
	case "refund":
		if _, err := tx.Exec(ctx, `UPDATE orders SET payment_status='refunded', updated_at=now()
			WHERE id::text=$1 AND status='cancelled' AND payment_status='paid'
			  AND NOT EXISTS (SELECT 1 FROM support_tickets t WHERE t.kind='refund' AND t.payload->>'orderId'=$1
			      AND t.id::text<>$2 AND t.status<>'closed')`, p.OrderID, ticketID); err != nil {
			return kind, userID, err
		}
		note = "وجه بازگردانده شد."
	default:
		return kind, userID, errNoTicketAction
	}
	if _, err := tx.Exec(ctx, `INSERT INTO ticket_messages (ticket_id, sender_id, sender_role, message) VALUES ($1,$2,'admin',$3)`,
		ticketID, adminID, note); err != nil {
		return kind, userID, err
	}
	if _, err := tx.Exec(ctx, `UPDATE support_tickets SET status='closed', updated_at=now(),
		payload=COALESCE(payload, '{}'::jsonb) || jsonb_build_object('resolvedAt', now()) WHERE id=$1`, ticketID); err != nil {
		return kind, userID, err
	}
	return kind, userID, tx.Commit(ctx)
}

var errNoTicketAction = errors.New("این تیکت نیاز به اقدام ویژه ندارد")

// PostTicketReply adds the owner's or an admin's message to an open ticket.
func PostTicketReply(ctx context.Context, pool *pgxpool.Pool, ticketID, senderID string, admin bool, message string) (ownerID string, err error) {
	tx, err := pool.Begin(ctx)
	if err != nil {
		return "", err
	}
	defer tx.Rollback(ctx)
	var status string
	if err := tx.QueryRow(ctx, `SELECT user_id::text, status::text FROM support_tickets WHERE id=$1 FOR UPDATE`, ticketID).
		Scan(&ownerID, &status); err != nil {
		return "", err
	}
	if ownerID != senderID && !admin {
		return "", pgx.ErrNoRows
	}
	if status == "closed" {
		return ownerID, ErrTicketClosed
	}
	role, next := "user", "open"
	if admin && ownerID != senderID {
		role, next = "admin", "answered"
	}
	if _, err := tx.Exec(ctx, `INSERT INTO ticket_messages (ticket_id, sender_id, sender_role, message) VALUES ($1,$2,$3,$4)`,
		ticketID, senderID, role, message); err != nil {
		return ownerID, err
	}
	if _, err := tx.Exec(ctx, `UPDATE support_tickets SET status=$1, updated_at=now() WHERE id=$2`, next, ticketID); err != nil {
		return ownerID, err
	}
	return ownerID, tx.Commit(ctx)
}

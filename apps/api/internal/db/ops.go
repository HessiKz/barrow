package db

import (
	"context"
	"encoding/json"
	"errors"
	"strings"

	"github.com/jackc/pgx/v5"
	"github.com/jackc/pgx/v5/pgxpool"
)

func CreateTicketKind(ctx context.Context, pool *pgxpool.Pool, userID, subject, message, kind string, payload []byte) (string, error) {
	if strings.TrimSpace(kind) == "" {
		kind = "support"
	}
	var ticketID string
	var err error
	if len(payload) == 0 {
		err = pool.QueryRow(ctx,
			`INSERT INTO support_tickets (user_id, subject, kind) VALUES ($1,$2,$3) RETURNING id`,
			userID, subject, kind).Scan(&ticketID)
	} else {
		err = pool.QueryRow(ctx,
			`INSERT INTO support_tickets (user_id, subject, kind, payload) VALUES ($1,$2,$3,$4::jsonb) RETURNING id`,
			userID, subject, kind, payload).Scan(&ticketID)
	}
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

func SetUserPhone(ctx context.Context, pool *pgxpool.Pool, userID, phone string) error {
	tag, err := pool.Exec(ctx, `UPDATE users SET phone=$1, phone_verified=true WHERE id=$2 AND NOT EXISTS (SELECT 1 FROM users WHERE phone=$1 AND id<>$2)`, phone, userID)
	if err != nil {
		return err
	}
	if tag.RowsAffected() == 0 {
		return errors.New("این شماره قبلاً ثبت شده")
	}
	return nil
}

func SetUserActive(ctx context.Context, pool *pgxpool.Pool, userID string, active bool) error {
	_, err := pool.Exec(ctx, `UPDATE users SET is_active=$2 WHERE id=$1`, userID, active)
	return err
}

func SoftDeleteUser(ctx context.Context, pool *pgxpool.Pool, userID string) error {
	tag, err := pool.Exec(ctx, `UPDATE users SET is_active=false, phone='d'||substr(replace(id::text,'-',''),1,19) WHERE id=$1 AND role::text <> 'admin'`, userID)
	if err != nil {
		return err
	}
	if tag.RowsAffected() == 0 {
		return errors.New("حذف این حساب مجاز نیست")
	}
	return nil
}

func SaveCourierBank(ctx context.Context, pool *pgxpool.Pool, userID, card, sheba string) error {
	tag, err := pool.Exec(ctx, `UPDATE courier_profiles SET card_number=$2, sheba=$3, updated_at=now() WHERE user_id=$1`, userID, card, sheba)
	if err != nil {
		return err
	}
	if tag.RowsAffected() == 0 {
		return pgx.ErrNoRows
	}
	return nil
}

func GetCourierBank(ctx context.Context, pool *pgxpool.Pool, userID string) (card, sheba string, err error) {
	err = pool.QueryRow(ctx, `SELECT COALESCE(card_number,''), COALESCE(sheba,'') FROM courier_profiles WHERE user_id=$1`, userID).Scan(&card, &sheba)
	return
}

func DebitWalletOnce(ctx context.Context, pool *pgxpool.Pool, userID string, amount int, description, ref string) error {
	return debitWalletOnce(ctx, pool, userID, amount, description, ref, false)
}

// DebitWalletDebt records a fee even when the balance cannot cover it.
// Cash commission is owed after the courier has already taken the fare in hand.
func DebitWalletDebt(ctx context.Context, pool *pgxpool.Pool, userID string, amount int, description, ref string) error {
	return debitWalletOnce(ctx, pool, userID, amount, description, ref, true)
}

func debitWalletOnce(ctx context.Context, pool *pgxpool.Pool, userID string, amount int, description, ref string, allowDebt bool) error {
	if amount <= 0 || ref == "" {
		return errors.New("invalid debit")
	}
	var exists int
	err := pool.QueryRow(ctx, `SELECT 1 FROM wallet_transactions WHERE reference_id=$1 LIMIT 1`, ref).Scan(&exists)
	if err == nil {
		return nil
	}
	if !errors.Is(err, pgx.ErrNoRows) {
		return err
	}
	walletID, _, err := GetWallet(ctx, pool, userID)
	if err != nil {
		return err
	}
	tx, err := pool.Begin(ctx)
	if err != nil {
		return err
	}
	defer tx.Rollback(ctx)
	var balance int
	if err := tx.QueryRow(ctx, `SELECT balance::int FROM wallets WHERE id=$1 FOR UPDATE`, walletID).Scan(&balance); err != nil {
		return err
	}
	if !allowDebt && balance < amount {
		return ErrInsufficientWallet
	}
	if _, err := tx.Exec(ctx, `UPDATE wallets SET balance=balance-$1 WHERE id=$2`, amount, walletID); err != nil {
		return err
	}
	if _, err := tx.Exec(ctx, `INSERT INTO wallet_transactions (wallet_id, type, amount, description, reference_id) VALUES ($1,'debit',$2,$3,$4)`,
		walletID, amount, description, ref); err != nil {
		return err
	}
	return tx.Commit(ctx)
}

func MarkOrderPayout(ctx context.Context, pool *pgxpool.Pool, orderID, ruleID string, commission, payout int) error {
	_, err := pool.Exec(ctx, `
		UPDATE orders SET commission_amount=$2, courier_payout=$3, commission_rule_id=NULLIF($4,'')::uuid, updated_at=now()
		WHERE id=$1 AND courier_payout IS NULL`, orderID, commission, payout, ruleID)
	return err
}

func CountCourierDelivered(ctx context.Context, pool *pgxpool.Pool, courierID string) (int, error) {
	var n int
	err := pool.QueryRow(ctx, `SELECT COUNT(*)::int FROM orders WHERE courier_id=$1 AND status='delivered'`, courierID).Scan(&n)
	return n, err
}

func CountCustomerDelivered(ctx context.Context, pool *pgxpool.Pool, customerID string) (int, error) {
	var n int
	err := pool.QueryRow(ctx, `SELECT COUNT(*)::int FROM orders WHERE customer_id=$1 AND status='delivered'`, customerID).Scan(&n)
	return n, err
}

func TicketKindPayload(ctx context.Context, pool *pgxpool.Pool, ticketID string) (kind string, payload []byte, userID, status string, err error) {
	var raw []byte
	err = pool.QueryRow(ctx, `SELECT COALESCE(kind,'support'), payload, user_id::text, status::text FROM support_tickets WHERE id=$1`, ticketID).
		Scan(&kind, &raw, &userID, &status)
	if err != nil {
		return "", nil, "", "", err
	}
	if len(raw) > 0 && json.Valid(raw) {
		payload = raw
	}
	return
}

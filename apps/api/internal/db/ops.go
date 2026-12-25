package db

import (
	"context"
	"errors"

	"github.com/jackc/pgx/v5"
	"github.com/jackc/pgx/v5/pgxpool"
)

func SetUserActive(ctx context.Context, pool *pgxpool.Pool, userID string, active bool) error {
	tx, err := pool.Begin(ctx)
	if err != nil {
		return err
	}
	defer tx.Rollback(ctx)
	if err := lockCourierTx(ctx, tx, userID); err != nil {
		return err
	}
	if _, err := tx.Exec(ctx, `UPDATE users SET is_active=$2 WHERE id=$1`, userID, active); err != nil {
		return err
	}
	if !active {
		if err := cancelCourierOffersTx(ctx, tx, userID, ""); err != nil {
			return err
		}
	}
	return tx.Commit(ctx)
}

func SoftDeleteUser(ctx context.Context, pool *pgxpool.Pool, userID string) error {
	tx, err := pool.Begin(ctx)
	if err != nil {
		return err
	}
	defer tx.Rollback(ctx)
	if err := lockCourierTx(ctx, tx, userID); err != nil {
		return err
	}
	tag, err := tx.Exec(ctx, `UPDATE users SET is_active=false, phone='d'||substr(replace(id::text,'-',''),1,19) WHERE id=$1 AND role::text <> 'admin'`, userID)
	if err != nil {
		return err
	}
	if tag.RowsAffected() == 0 {
		return errors.New("حذف این حساب مجاز نیست")
	}
	if err := cancelCourierOffersTx(ctx, tx, userID, ""); err != nil {
		return err
	}
	return tx.Commit(ctx)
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

package db

import (
	"context"

	"github.com/barrow/api/internal/types"
	"github.com/jackc/pgx/v5/pgxpool"
)

func GetActivePricing(ctx context.Context, pool *pgxpool.Pool, tier string) (*types.PricingRule, error) {
	row := pool.QueryRow(ctx, `SELECT id, tier, base_fee, per_km_rate, min_fee,
		weight_surcharge_threshold, weight_surcharge_per_kg, effective_date, is_active, set_by_admin_id, created_at
		FROM pricing_rules WHERE tier=$1 AND is_active=true ORDER BY effective_date DESC LIMIT 1`, tier)
	r := &types.PricingRule{}
	err := row.Scan(&r.ID, &r.Tier, &r.BaseFee, &r.PerKmRate, &r.MinFee,
		&r.WeightSurchargeThreshold, &r.WeightSurchargePerKg, &r.EffectiveDate, &r.IsActive, &r.SetByAdminID, &r.CreatedAt)
	if err != nil {
		return nil, err
	}
	return r, nil
}

func CreatePricingRule(ctx context.Context, pool *pgxpool.Pool, r *types.PricingRule) error {
	tx, err := pool.Begin(ctx)
	if err != nil {
		return err
	}
	defer tx.Rollback(ctx)
	_, err = tx.Exec(ctx, `UPDATE pricing_rules SET is_active=false WHERE tier=$1`, r.Tier)
	if err != nil {
		return err
	}
	_, err = tx.Exec(ctx, `INSERT INTO pricing_rules
		(tier, base_fee, per_km_rate, min_fee, weight_surcharge_threshold, weight_surcharge_per_kg, set_by_admin_id)
		VALUES ($1,$2,$3,$4,$5,$6,$7)`,
		r.Tier, r.BaseFee, r.PerKmRate, r.MinFee, r.WeightSurchargeThreshold, r.WeightSurchargePerKg, r.SetByAdminID)
	if err != nil {
		return err
	}
	return tx.Commit(ctx)
}

func GetActiveCommission(ctx context.Context, pool *pgxpool.Pool, tier string) (*types.CommissionRule, error) {
	row := pool.QueryRow(ctx, `SELECT id, tier, commission_type, commission_value, effective_date, is_active, set_by_admin_id, created_at
		FROM commission_rules WHERE tier=$1 AND is_active=true ORDER BY effective_date DESC LIMIT 1`, tier)
	r := &types.CommissionRule{}
	err := row.Scan(&r.ID, &r.Tier, &r.CommissionType, &r.CommissionValue, &r.EffectiveDate, &r.IsActive, &r.SetByAdminID, &r.CreatedAt)
	if err != nil {
		return nil, err
	}
	return r, nil
}

func CreateCommissionRule(ctx context.Context, pool *pgxpool.Pool, r *types.CommissionRule) error {
	tx, err := pool.Begin(ctx)
	if err != nil {
		return err
	}
	defer tx.Rollback(ctx)
	_, err = tx.Exec(ctx, `UPDATE commission_rules SET is_active=false WHERE tier=$1`, r.Tier)
	if err != nil {
		return err
	}
	_, err = tx.Exec(ctx, `INSERT INTO commission_rules (tier, commission_type, commission_value, set_by_admin_id) VALUES ($1,$2,$3,$4)`,
		r.Tier, r.CommissionType, r.CommissionValue, r.SetByAdminID)
	if err != nil {
		return err
	}
	return tx.Commit(ctx)
}

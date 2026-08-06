ALTER TYPE courier_tier ADD VALUE IF NOT EXISTS 'hand_cart';

-- Existing installations inherit the current active four-wheel rules so the
-- new tier can be quoted immediately. Admins can then set separate rules.
INSERT INTO pricing_rules (
  tier, base_fee, per_km_rate, min_fee, weight_surcharge_threshold,
  weight_surcharge_per_kg, effective_date, is_active, set_by_admin_id
)
SELECT
  'hand_cart', base_fee, per_km_rate, min_fee, weight_surcharge_threshold,
  weight_surcharge_per_kg, now(), true, set_by_admin_id
FROM (
  SELECT *
  FROM pricing_rules
  WHERE tier = 'four_wheel' AND is_active = true
  ORDER BY effective_date DESC
  LIMIT 1
) AS four_wheel_rule
WHERE NOT EXISTS (SELECT 1 FROM pricing_rules WHERE tier = 'hand_cart');

INSERT INTO commission_rules (
  tier, commission_type, commission_value, effective_date, is_active, set_by_admin_id
)
SELECT
  'hand_cart', commission_type, commission_value, now(), true, set_by_admin_id
FROM (
  SELECT *
  FROM commission_rules
  WHERE tier = 'four_wheel' AND is_active = true
  ORDER BY effective_date DESC
  LIMIT 1
) AS four_wheel_rule
WHERE NOT EXISTS (SELECT 1 FROM commission_rules WHERE tier = 'hand_cart');

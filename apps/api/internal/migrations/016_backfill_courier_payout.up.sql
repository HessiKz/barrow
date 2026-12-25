UPDATE orders o
SET
  commission_amount = (COALESCE(NULLIF(o.final_price, 0), o.quoted_price) * c.commission_value / 100),
  courier_payout = COALESCE(NULLIF(o.final_price, 0), o.quoted_price)
    - (COALESCE(NULLIF(o.final_price, 0), o.quoted_price) * c.commission_value / 100),
  commission_rule_id = c.id
FROM (
  SELECT DISTINCT ON (tier) id, tier, commission_value
  FROM commission_rules
  WHERE is_active AND commission_type::text = 'percentage'
  ORDER BY tier, effective_date DESC
) c
WHERE o.tier = c.tier
  AND o.status = 'delivered'
  AND (o.courier_payout IS NULL OR o.courier_payout = 0);

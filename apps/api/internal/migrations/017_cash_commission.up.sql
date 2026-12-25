-- Cash fares were credited to the courier. Those trips are reversed,
-- and the recorded commission is charged instead.
WITH cash AS (
  SELECT o.id,
         o.order_number,
         t.wallet_id,
         t.amount::bigint AS credited,
         GREATEST(COALESCE(o.commission_amount, 0), 0)::bigint AS fee
  FROM orders o
  JOIN wallet_transactions t
    ON t.reference_id = 'earn:' || o.id::text
   AND t.type = 'credit'
  WHERE o.status = 'delivered'
    AND o.payment_method::text = 'cash'
),
reversals AS (
  INSERT INTO wallet_transactions (wallet_id, type, amount, description, reference_id, order_id)
  SELECT c.wallet_id, 'debit', c.credited,
         left('برگشت اعتبار سفر نقدی ' || c.order_number, 200),
         'earn-reversal:' || c.id::text,
         c.id
  FROM cash c
  WHERE c.credited > 0
    AND NOT EXISTS (
      SELECT 1 FROM wallet_transactions x WHERE x.reference_id = 'earn-reversal:' || c.id::text
    )
  RETURNING wallet_id, amount
),
fees AS (
  INSERT INTO wallet_transactions (wallet_id, type, amount, description, reference_id, order_id)
  SELECT c.wallet_id, 'debit', c.fee,
         left('کارمزد سفر نقدی ' || c.order_number, 200),
         'fee:' || c.id::text,
         c.id
  FROM cash c
  WHERE c.fee > 0
    AND NOT EXISTS (
      SELECT 1 FROM wallet_transactions x WHERE x.reference_id = 'fee:' || c.id::text
    )
  RETURNING wallet_id, amount
),
delta AS (
  SELECT wallet_id, SUM(amount)::bigint AS amt
  FROM (
    SELECT wallet_id, amount FROM reversals
    UNION ALL
    SELECT wallet_id, amount FROM fees
  ) moved
  GROUP BY wallet_id
)
UPDATE wallets w
SET balance = balance - d.amt
FROM delta d
WHERE w.id = d.wallet_id;

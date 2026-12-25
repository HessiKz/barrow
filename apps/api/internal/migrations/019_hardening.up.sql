-- Money, OTP, KYC and push hardening. Safe to run on a live database.

-- Fail fast rather than queue behind a long transaction and stall every request.
SET LOCAL lock_timeout = '5s';

-- The server is now the only creator of refund tickets, but the old API accepted
-- any kind from a user. Before this migration no refund ticket is genuine.
DO $$
BEGIN
  IF NOT EXISTS (SELECT 1 FROM information_schema.columns
                 WHERE table_schema = current_schema() AND table_name = 'orders' AND column_name = 'paid_amount') THEN
    UPDATE support_tickets SET kind = 'support' WHERE kind = 'refund';
  END IF;
END $$;

-- OTP codes are stored hashed (64 hex chars) and can be tied to a logged-in user.
ALTER TYPE otp_purpose ADD VALUE IF NOT EXISTS 'guardian_consent';
ALTER TABLE otp_codes ALTER COLUMN code TYPE VARCHAR(64);
ALTER TABLE otp_codes ADD COLUMN IF NOT EXISTS user_id UUID REFERENCES users(id) ON DELETE CASCADE;
ALTER TABLE otp_codes ADD COLUMN IF NOT EXISTS verified_at TIMESTAMPTZ;
CREATE INDEX IF NOT EXISTS otp_codes_phone_created_idx ON otp_codes (phone, created_at DESC);

-- What the gateway actually collected, and what the courier took in cash.
-- NULL on old rows.
ALTER TABLE orders ADD COLUMN IF NOT EXISTS paid_amount INT;
ALTER TABLE orders ADD COLUMN IF NOT EXISTS cash_collected INT;

-- Fill in what is known for unfinished paid orders, so that a later price rise
-- shows as money still due.
UPDATE orders o SET paid_amount = p.amount
  FROM payments p
  WHERE p.order_id = o.id AND p.status = 'verified' AND o.paid_amount IS NULL
    AND o.payment_status = 'paid' AND o.status NOT IN ('delivered', 'cancelled', 'paid', 'closed');
UPDATE orders o SET paid_amount = t.amount
  FROM wallet_transactions t
  WHERE t.reference_id = 'order:' || o.id::text AND t.type = 'debit' AND o.paid_amount IS NULL
    AND o.payment_status = 'paid' AND o.status NOT IN ('delivered', 'cancelled', 'paid', 'closed');

ALTER TABLE courier_profiles ADD COLUMN IF NOT EXISTS kyc_rejections INT NOT NULL DEFAULT 0;
UPDATE courier_profiles SET kyc_rejections = 1 WHERE kyc_status = 'rejected' AND kyc_rejections = 0;

-- One wallet movement per reference. References that are already duplicated
-- are left untouched (money history is never deleted) and excluded.
DO $$
DECLARE
  dups TEXT;
BEGIN
  SELECT string_agg(quote_literal(reference_id), ',') INTO dups FROM (
    SELECT reference_id FROM wallet_transactions
    WHERE reference_id IS NOT NULL GROUP BY reference_id HAVING count(*) > 1
  ) d;
  IF to_regclass('wallet_transactions_reference_uq') IS NULL THEN
    EXECUTE 'CREATE UNIQUE INDEX wallet_transactions_reference_uq ON wallet_transactions (reference_id) WHERE reference_id IS NOT NULL'
      || COALESCE(' AND reference_id NOT IN (' || dups || ')', '');
    IF dups IS NOT NULL THEN
      RAISE WARNING 'duplicate wallet references kept: %', dups;
    END IF;
  END IF;
END $$;

-- Several devices per user: the endpoint identifies a subscription.
DELETE FROM push_subscriptions a USING push_subscriptions b
  WHERE a.endpoint = b.endpoint
    AND (a.updated_at, a.user_id::text) < (b.updated_at, b.user_id::text);
ALTER TABLE push_subscriptions DROP CONSTRAINT IF EXISTS push_subscriptions_pkey;
ALTER TABLE push_subscriptions ADD CONSTRAINT push_subscriptions_pkey PRIMARY KEY (endpoint);
CREATE INDEX IF NOT EXISTS push_subscriptions_user_idx ON push_subscriptions (user_id);

CREATE INDEX IF NOT EXISTS orders_customer_created_idx ON orders (customer_id, created_at DESC);
CREATE INDEX IF NOT EXISTS orders_courier_created_idx ON orders (courier_id, created_at DESC);
CREATE INDEX IF NOT EXISTS orders_payment_ref_idx ON orders (payment_ref_id) WHERE payment_ref_id IS NOT NULL;
CREATE INDEX IF NOT EXISTS wallet_transactions_wallet_idx ON wallet_transactions (wallet_id, created_at DESC);
CREATE INDEX IF NOT EXISTS payments_user_idx ON payments (user_id) WHERE user_id IS NOT NULL;
CREATE INDEX IF NOT EXISTS ticket_messages_ticket_idx ON ticket_messages (ticket_id, created_at);
CREATE INDEX IF NOT EXISTS support_tickets_user_idx ON support_tickets (user_id, created_at DESC);
CREATE INDEX IF NOT EXISTS courier_locations_order_idx ON courier_locations (order_id, recorded_at DESC);

-- The 'guardian_consent' enum value stays: Postgres cannot drop enum values.
DROP INDEX IF EXISTS courier_locations_order_idx;
DROP INDEX IF EXISTS support_tickets_user_idx;
DROP INDEX IF EXISTS ticket_messages_ticket_idx;
DROP INDEX IF EXISTS payments_user_idx;
DROP INDEX IF EXISTS wallet_transactions_wallet_idx;
DROP INDEX IF EXISTS orders_payment_ref_idx;
DROP INDEX IF EXISTS orders_courier_created_idx;
DROP INDEX IF EXISTS orders_customer_created_idx;
DROP INDEX IF EXISTS push_subscriptions_user_idx;
ALTER TABLE push_subscriptions DROP CONSTRAINT IF EXISTS push_subscriptions_pkey;
DELETE FROM push_subscriptions a USING push_subscriptions b
  WHERE a.user_id = b.user_id AND (a.updated_at, a.endpoint) < (b.updated_at, b.endpoint);
ALTER TABLE push_subscriptions ADD CONSTRAINT push_subscriptions_pkey PRIMARY KEY (user_id);
DROP INDEX IF EXISTS wallet_transactions_reference_uq;
ALTER TABLE courier_profiles DROP COLUMN IF EXISTS kyc_rejections;
ALTER TABLE orders DROP COLUMN IF EXISTS cash_collected;
ALTER TABLE orders DROP COLUMN IF EXISTS paid_amount;
DROP INDEX IF EXISTS otp_codes_phone_created_idx;
ALTER TABLE otp_codes DROP COLUMN IF EXISTS verified_at;
ALTER TABLE otp_codes DROP COLUMN IF EXISTS user_id;

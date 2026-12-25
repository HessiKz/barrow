ALTER TABLE users ALTER COLUMN phone TYPE VARCHAR(20);

ALTER TABLE courier_profiles
  ADD COLUMN IF NOT EXISTS card_number VARCHAR(16),
  ADD COLUMN IF NOT EXISTS sheba VARCHAR(26);

ALTER TABLE support_tickets
  ADD COLUMN IF NOT EXISTS kind VARCHAR(32) NOT NULL DEFAULT 'support',
  ADD COLUMN IF NOT EXISTS payload JSONB;

INSERT INTO app_settings (key, value) VALUES
  ('referral_customer_referrer_pct', '20'),
  ('referral_courier_referrer_pct', '20')
ON CONFLICT (key) DO NOTHING;

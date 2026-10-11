ALTER TABLE users ADD COLUMN IF NOT EXISTS referral_code VARCHAR(16);
ALTER TABLE users ADD COLUMN IF NOT EXISTS referred_by UUID REFERENCES users(id);

CREATE UNIQUE INDEX IF NOT EXISTS users_referral_code_uq
  ON users (referral_code) WHERE referral_code IS NOT NULL AND referral_code <> '';

INSERT INTO app_settings (key, value) VALUES
  ('referral_enabled', 'true'),
  ('referral_customer_referrer_toman', '20000'),
  ('referral_customer_invitee_toman', '10000'),
  ('referral_courier_referrer_toman', '30000'),
  ('referral_courier_invitee_toman', '15000')
ON CONFLICT (key) DO NOTHING;

CREATE TABLE IF NOT EXISTS app_settings (
  key VARCHAR(64) PRIMARY KEY,
  value TEXT NOT NULL,
  updated_at TIMESTAMPTZ DEFAULT now()
);

INSERT INTO app_settings (key, value) VALUES
  ('max_order_distance_km', '5'),
  ('max_courier_wait_min', '30'),
  ('max_kyc_retries', '3'),
  ('default_commission_pct', '15'),
  ('maintenance_mode', 'false')
ON CONFLICT (key) DO NOTHING;

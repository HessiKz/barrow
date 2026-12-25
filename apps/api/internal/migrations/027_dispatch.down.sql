SET LOCAL lock_timeout = '5s';

DROP INDEX IF EXISTS orders_courier_active_idx;
ALTER TABLE courier_profiles DROP COLUMN IF EXISTS online_since;
ALTER TABLE courier_profiles DROP COLUMN IF EXISTS location_at;
DROP TABLE IF EXISTS dispatch_values;
DROP TABLE IF EXISTS dispatch_eta_factor;
DROP TABLE IF EXISTS dispatch_offers;
DROP TABLE IF EXISTS order_dispatch;
DROP TABLE IF EXISTS dispatch_config;

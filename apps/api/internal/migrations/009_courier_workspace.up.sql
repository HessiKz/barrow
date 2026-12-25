-- Operators who may use every panel without courier KYC.
-- (The real phone numbers are kept out of the public repository. Example:
--  UPDATE users SET role = 'admin' WHERE phone IN ('09000000001');)

-- Presence is real only while the app keeps sending heartbeats.
ALTER TABLE courier_profiles ADD COLUMN IF NOT EXISTS last_seen_at TIMESTAMPTZ;
UPDATE courier_profiles SET is_online = false;

CREATE TABLE IF NOT EXISTS courier_vehicles (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  courier_id UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  tier courier_tier NOT NULL,
  title VARCHAR(80) NOT NULL DEFAULT '',
  color VARCHAR(40) NOT NULL DEFAULT '',
  capacity_kg NUMERIC(5,1),
  notes TEXT NOT NULL DEFAULT '',
  is_active BOOLEAN NOT NULL DEFAULT false,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS courier_vehicles_courier_idx ON courier_vehicles (courier_id, created_at);
CREATE UNIQUE INDEX IF NOT EXISTS courier_vehicles_one_active ON courier_vehicles (courier_id) WHERE is_active;

CREATE TABLE IF NOT EXISTS courier_vehicle_photos (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  vehicle_id UUID NOT NULL REFERENCES courier_vehicles(id) ON DELETE CASCADE,
  url TEXT NOT NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS courier_vehicle_photos_vehicle_idx ON courier_vehicle_photos (vehicle_id, created_at);

-- Each existing courier keeps the vehicle they registered with as their active one.
INSERT INTO courier_vehicles (courier_id, tier, title, notes, is_active)
SELECT cp.user_id,
       cp.tier,
       CASE cp.tier
         WHEN 'four_wheel' THEN 'گاری'
         WHEN 'hand_cart' THEN 'چرخ‌دستی'
         WHEN 'two_wheel' THEN 'دوچرخه'
         ELSE 'پیاده'
       END,
       COALESCE(cp.vehicle_notes, ''),
       true
FROM courier_profiles cp
WHERE NOT EXISTS (SELECT 1 FROM courier_vehicles v WHERE v.courier_id = cp.user_id);

INSERT INTO courier_vehicle_photos (vehicle_id, url)
SELECT v.id, cp.vehicle_photo_url
FROM courier_vehicles v
JOIN courier_profiles cp ON cp.user_id = v.courier_id
WHERE v.is_active
  AND cp.vehicle_photo_url IS NOT NULL
  AND cp.vehicle_photo_url NOT IN ('', 'draft')
  AND NOT EXISTS (SELECT 1 FROM courier_vehicle_photos p WHERE p.vehicle_id = v.id);

CREATE TABLE IF NOT EXISTS courier_preferences (
  user_id UUID PRIMARY KEY REFERENCES users(id) ON DELETE CASCADE,
  radius_m INT NOT NULL DEFAULT 3000 CHECK (radius_m BETWEEN 500 AND 30000),
  pref_origin_label TEXT,
  pref_origin_lat DOUBLE PRECISION,
  pref_origin_lng DOUBLE PRECISION,
  pref_dest_label TEXT,
  pref_dest_lat DOUBLE PRECISION,
  pref_dest_lng DOUBLE PRECISION,
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

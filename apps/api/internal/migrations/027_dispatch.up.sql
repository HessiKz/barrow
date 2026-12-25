-- Offering an order to one chosen courier at a time (docs/redesign/DISPATCH.md).
-- Additive. The mode starts as 'off', which behaves exactly as before.

-- Fail fast rather than queue behind a long transaction and stall every request.
SET LOCAL lock_timeout = '5s';

CREATE TABLE IF NOT EXISTS dispatch_config (
  id BOOLEAN PRIMARY KEY DEFAULT true CHECK (id),
  mode TEXT NOT NULL DEFAULT 'off' CHECK (mode IN ('off','shadow','on')),
  offer_seconds INT NOT NULL DEFAULT 30 CHECK (offer_seconds BETWEEN 1 AND 300),
  max_rounds INT NOT NULL DEFAULT 4 CHECK (max_rounds >= 0),
  search_seconds INT NOT NULL DEFAULT 120 CHECK (search_seconds >= 0),
  hold_seconds INT NOT NULL DEFAULT 0 CHECK (hold_seconds >= 0),
  value_weight DOUBLE PRECISION NOT NULL DEFAULT 0 CHECK (value_weight >= 0),
  -- When the nightly learning last ran.
  learned_at TIMESTAMPTZ,
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now()
);
INSERT INTO dispatch_config (id) VALUES (true) ON CONFLICT (id) DO NOTHING;

-- One row per order that entered a search. An order without one is open.
CREATE TABLE IF NOT EXISTS order_dispatch (
  order_id UUID PRIMARY KEY REFERENCES orders(id) ON DELETE CASCADE,
  phase TEXT NOT NULL DEFAULT 'searching' CHECK (phase IN ('searching','open')),
  -- Searched in shadow mode: decisions are only logged, the order stays open.
  shadow BOOLEAN NOT NULL DEFAULT false,
  rounds INT NOT NULL DEFAULT 0,
  held_s INT NOT NULL DEFAULT 0,
  hold_courier_id UUID REFERENCES users(id) ON DELETE SET NULL,
  -- NULL: the dispatcher has nothing to do for this order.
  next_attempt_at TIMESTAMPTZ,
  search_started_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  released_at TIMESTAMPTZ,
  opened_at TIMESTAMPTZ,
  open_reason TEXT,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS order_dispatch_due_idx ON order_dispatch (next_attempt_at)
  WHERE phase = 'searching' AND next_attempt_at IS NOT NULL;
CREATE INDEX IF NOT EXISTS order_dispatch_opened_idx ON order_dispatch (opened_at) WHERE opened_at IS NOT NULL;

CREATE TABLE IF NOT EXISTS dispatch_offers (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  order_id UUID NOT NULL REFERENCES orders(id) ON DELETE CASCADE,
  courier_id UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  round INT NOT NULL DEFAULT 0,
  status TEXT NOT NULL CHECK (status IN ('pending','accepted','declined','expired','cancelled','released','shadow')),
  offered_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  expires_at TIMESTAMPTZ NOT NULL,
  responded_at TIMESTAMPTZ,
  eta_s INT,
  -- The travel time before the learned correction; learning uses only this.
  eta_raw_s INT,
  eta_source TEXT CHECK (eta_source IN ('road','estimate')),
  distance_m INT,
  cost DOUBLE PRECISION,
  cost_parts JSONB,
  candidates JSONB
);
CREATE UNIQUE INDEX IF NOT EXISTS dispatch_offers_courier_pending_uq ON dispatch_offers (courier_id) WHERE status = 'pending';
CREATE UNIQUE INDEX IF NOT EXISTS dispatch_offers_order_pending_uq ON dispatch_offers (order_id) WHERE status = 'pending';
CREATE INDEX IF NOT EXISTS dispatch_offers_order_idx ON dispatch_offers (order_id);
CREATE INDEX IF NOT EXISTS dispatch_offers_courier_idx ON dispatch_offers (courier_id, offered_at DESC);
CREATE INDEX IF NOT EXISTS dispatch_offers_expiry_idx ON dispatch_offers (expires_at) WHERE status = 'pending';
CREATE INDEX IF NOT EXISTS dispatch_offers_offered_idx ON dispatch_offers (offered_at);

CREATE TABLE IF NOT EXISTS dispatch_eta_factor (
  tier courier_tier PRIMARY KEY,
  factor DOUBLE PRECISION NOT NULL,
  samples INT NOT NULL,
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS dispatch_values (
  cell TEXT NOT NULL,
  hour_bucket INT NOT NULL,
  value DOUBLE PRECISION NOT NULL,
  samples INT NOT NULL,
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  PRIMARY KEY (cell, hour_bucket)
);

-- location_at: when current_location was reported (last_seen_at also moves
-- without a new position). online_since: when the courier last switched on.
ALTER TABLE courier_profiles ADD COLUMN IF NOT EXISTS location_at TIMESTAMPTZ;
ALTER TABLE courier_profiles ADD COLUMN IF NOT EXISTS online_since TIMESTAMPTZ;

CREATE INDEX IF NOT EXISTS orders_courier_active_idx ON orders (courier_id)
  WHERE status IN ('matched','picked_up','weight_dispute_pending','in_transit');

-- A gateway verification whose answer was lost may have taken money. These
-- columns remember it until the gateway says yes or no. Safe on a live database.
SET LOCAL lock_timeout = '5s';

ALTER TABLE payments ADD COLUMN IF NOT EXISTS unknown_since TIMESTAMPTZ;
ALTER TABLE payments ADD COLUMN IF NOT EXISTS check_attempts INT NOT NULL DEFAULT 0;
ALTER TABLE payments ADD COLUMN IF NOT EXISTS next_check_at TIMESTAMPTZ;
CREATE INDEX IF NOT EXISTS payments_unknown_idx ON payments (order_id) WHERE unknown_since IS NOT NULL;

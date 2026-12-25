-- Where the trip was when the weight was disputed, to continue from there.
SET LOCAL lock_timeout = '5s';

ALTER TABLE weight_disputes ADD COLUMN IF NOT EXISTS order_status VARCHAR(32);

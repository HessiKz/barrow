DROP INDEX IF EXISTS payments_unknown_idx;
ALTER TABLE payments DROP COLUMN IF EXISTS next_check_at;
ALTER TABLE payments DROP COLUMN IF EXISTS check_attempts;
ALTER TABLE payments DROP COLUMN IF EXISTS unknown_since;

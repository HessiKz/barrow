-- The routing provider's walking time for the priced route. NULL on older orders.
-- A nullable column without a default changes only the catalogue.
SET LOCAL lock_timeout = '5s';

ALTER TABLE orders ADD COLUMN IF NOT EXISTS walking_duration_s INT;

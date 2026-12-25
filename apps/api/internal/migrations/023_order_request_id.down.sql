DROP INDEX IF EXISTS orders_request_uq;
ALTER TABLE orders DROP COLUMN IF EXISTS client_request_id;

-- One attempt to place an order, named by the client, makes one order.
SET LOCAL lock_timeout = '5s';

ALTER TABLE orders ADD COLUMN IF NOT EXISTS client_request_id VARCHAR(64);
CREATE UNIQUE INDEX IF NOT EXISTS orders_request_uq ON orders (customer_id, client_request_id) WHERE client_request_id IS NOT NULL;

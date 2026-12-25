-- Indexes for the paged admin lists. Small tables, so built in place.
SET LOCAL lock_timeout = '5s';

CREATE INDEX IF NOT EXISTS orders_created_idx ON orders (created_at DESC);
CREATE INDEX IF NOT EXISTS users_created_idx ON users (created_at DESC);
CREATE INDEX IF NOT EXISTS payments_created_idx ON payments (created_at DESC);
CREATE INDEX IF NOT EXISTS support_tickets_updated_idx ON support_tickets (updated_at DESC);
CREATE INDEX IF NOT EXISTS notifications_sent_idx ON notifications (sent_at DESC);
CREATE INDEX IF NOT EXISTS weight_disputes_order_idx ON weight_disputes (order_id);

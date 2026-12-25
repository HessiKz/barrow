-- Where a notification leads. Nullable: older rows and broadcasts have no link.
SET LOCAL lock_timeout = '5s';

ALTER TABLE notifications ADD COLUMN IF NOT EXISTS order_id UUID REFERENCES orders(id) ON DELETE SET NULL;
ALTER TABLE notifications ADD COLUMN IF NOT EXISTS ticket_id UUID REFERENCES support_tickets(id) ON DELETE SET NULL;
ALTER TABLE notifications ADD COLUMN IF NOT EXISTS link_url VARCHAR(300);
CREATE INDEX IF NOT EXISTS user_notifications_user_time_idx ON user_notifications (user_id, delivered_at DESC);

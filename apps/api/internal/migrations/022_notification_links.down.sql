DROP INDEX IF EXISTS user_notifications_user_time_idx;
ALTER TABLE notifications DROP COLUMN IF EXISTS link_url;
ALTER TABLE notifications DROP COLUMN IF EXISTS ticket_id;
ALTER TABLE notifications DROP COLUMN IF EXISTS order_id;

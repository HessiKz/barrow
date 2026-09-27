DROP TABLE IF EXISTS order_messages;
ALTER TABLE orders DROP COLUMN IF EXISTS recipient_name;
ALTER TABLE orders DROP COLUMN IF EXISTS recipient_phone;

ALTER TABLE orders ADD COLUMN IF NOT EXISTS recipient_name VARCHAR(100);
ALTER TABLE orders ADD COLUMN IF NOT EXISTS recipient_phone VARCHAR(15);

CREATE TABLE IF NOT EXISTS order_messages (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  order_id UUID NOT NULL REFERENCES orders(id) ON DELETE CASCADE,
  sender_id UUID NOT NULL REFERENCES users(id),
  sender_role VARCHAR(20) NOT NULL,
  message TEXT NOT NULL,
  created_at TIMESTAMPTZ DEFAULT now()
);

CREATE INDEX IF NOT EXISTS order_messages_order_created_idx
  ON order_messages (order_id, created_at);

-- Existing PB-###### values become an 8-digit number. Collisions get a fresh one.
DO $$
DECLARE
  r RECORD;
  candidate TEXT;
  n INT;
  digits TEXT;
BEGIN
  FOR r IN SELECT id, order_number FROM orders WHERE order_number !~ '^[0-9]{8}$'
  LOOP
    digits := REGEXP_REPLACE(r.order_number, '[^0-9]', '', 'g');
    candidate := LPAD(COALESCE(NULLIF(digits, ''), '0'), 8, '0');
    IF candidate = '00000000' OR EXISTS (
      SELECT 1 FROM orders WHERE order_number = candidate AND id <> r.id
    ) THEN
      LOOP
        n := 10000000 + FLOOR(RANDOM() * 90000000)::INT;
        candidate := n::TEXT;
        EXIT WHEN NOT EXISTS (SELECT 1 FROM orders WHERE order_number = candidate);
      END LOOP;
    END IF;
    UPDATE orders SET order_number = candidate WHERE id = r.id;
  END LOOP;
END $$;

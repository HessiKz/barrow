ALTER TABLE orders ADD COLUMN IF NOT EXISTS paid_by VARCHAR(20) NOT NULL DEFAULT 'sender';
DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM pg_constraint WHERE conname = 'orders_paid_by_check'
  ) THEN
    ALTER TABLE orders ADD CONSTRAINT orders_paid_by_check CHECK (paid_by IN ('sender','recipient'));
  END IF;
END $$;

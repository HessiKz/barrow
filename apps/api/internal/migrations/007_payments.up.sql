CREATE TABLE IF NOT EXISTS payments (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  order_id UUID NOT NULL REFERENCES orders(id),
  authority VARCHAR(64) NOT NULL,
  amount INT NOT NULL,
  status VARCHAR(20) NOT NULL DEFAULT 'pending',
  ref_id VARCHAR,
  created_at TIMESTAMPTZ DEFAULT now(),
  verified_at TIMESTAMPTZ,
  CONSTRAINT payments_authority_unique UNIQUE (authority),
  CONSTRAINT payments_status_check CHECK (status IN ('pending','verified','failed','cancelled'))
);

CREATE INDEX IF NOT EXISTS payments_order_id_idx ON payments (order_id);
CREATE UNIQUE INDEX IF NOT EXISTS payments_one_verified_per_order
  ON payments (order_id) WHERE status = 'verified';

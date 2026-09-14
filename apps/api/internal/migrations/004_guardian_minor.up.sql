ALTER TABLE users ADD COLUMN IF NOT EXISTS birth_date DATE NULL;

CREATE TABLE IF NOT EXISTS guardian_consents (
  id BIGSERIAL PRIMARY KEY,
  user_id BIGINT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  guardian_full_name TEXT NOT NULL,
  guardian_national_id TEXT NULL,
  guardian_mobile TEXT NOT NULL,
  otp_verified BOOLEAN NOT NULL DEFAULT false,
  letter_url TEXT NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_guardian_consents_user ON guardian_consents(user_id);

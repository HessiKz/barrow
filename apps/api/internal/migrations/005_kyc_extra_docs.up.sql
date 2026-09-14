ALTER TABLE courier_profiles
  ADD COLUMN IF NOT EXISTS national_id_back_url TEXT,
  ADD COLUMN IF NOT EXISTS birth_cert_photo_url TEXT,
  ADD COLUMN IF NOT EXISTS vehicle_photo_url TEXT,
  ADD COLUMN IF NOT EXISTS vehicle_notes TEXT;

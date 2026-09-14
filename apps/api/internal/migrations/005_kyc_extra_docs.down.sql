ALTER TABLE courier_profiles
  DROP COLUMN IF EXISTS national_id_back_url,
  DROP COLUMN IF EXISTS birth_cert_photo_url,
  DROP COLUMN IF EXISTS vehicle_photo_url,
  DROP COLUMN IF EXISTS vehicle_notes;

-- When the courier sent the documents for review. NULL: registration not finished.
SET LOCAL lock_timeout = '5s';

ALTER TABLE courier_profiles ADD COLUMN IF NOT EXISTS submitted_at TIMESTAMPTZ;

-- Existing rows: decided ones, and pending ones holding every required document.
UPDATE courier_profiles SET submitted_at = updated_at
WHERE submitted_at IS NULL AND (
	kyc_status <> 'pending' OR (
		national_id_photo_url NOT IN ('', 'draft') AND selfie_photo_url NOT IN ('', 'draft')
		AND COALESCE(national_id_back_url, '') NOT IN ('', 'draft')
		AND COALESCE(birth_cert_photo_url, '') NOT IN ('', 'draft')
		AND COALESCE(liveness_video_url, '') NOT IN ('', 'draft')
		AND (tier = 'on_foot' OR COALESCE(vehicle_photo_url, '') NOT IN ('', 'draft'))));

-- Set after the backfill so that rows written directly (an older API, seeds)
-- count as sent, as before. The API itself inserts NULL for a new draft.
ALTER TABLE courier_profiles ALTER COLUMN submitted_at SET DEFAULT now();

ALTER TABLE users ADD COLUMN IF NOT EXISTS avatar_url TEXT;

UPDATE users u
SET avatar_url = cp.selfie_photo_url
FROM courier_profiles cp
WHERE cp.user_id = u.id
  AND (u.avatar_url IS NULL OR u.avatar_url = '')
  AND cp.selfie_photo_url IS NOT NULL
  AND cp.selfie_photo_url NOT IN ('', 'draft');

ALTER TABLE users DROP COLUMN IF EXISTS referred_by;
ALTER TABLE users DROP COLUMN IF EXISTS referral_code;
DELETE FROM app_settings WHERE key LIKE 'referral_%';

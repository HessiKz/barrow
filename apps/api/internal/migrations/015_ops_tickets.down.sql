ALTER TABLE courier_profiles
  DROP COLUMN IF EXISTS card_number,
  DROP COLUMN IF EXISTS sheba;

ALTER TABLE support_tickets
  DROP COLUMN IF EXISTS kind,
  DROP COLUMN IF EXISTS payload;

DELETE FROM app_settings WHERE key IN (
  'referral_customer_referrer_pct',
  'referral_courier_referrer_pct'
);

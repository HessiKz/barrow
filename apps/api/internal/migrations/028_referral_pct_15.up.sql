-- The referrer's share of the first trip's commission goes from 20 to 15 percent.
-- A value an admin has set to something else is kept.
UPDATE app_settings SET value = '15'
WHERE key IN ('referral_customer_referrer_pct', 'referral_courier_referrer_pct') AND value = '20';

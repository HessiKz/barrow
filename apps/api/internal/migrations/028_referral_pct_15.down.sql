UPDATE app_settings SET value = '20'
WHERE key IN ('referral_customer_referrer_pct', 'referral_courier_referrer_pct') AND value = '15';

-- Extra states introduced by migrations 019 and 020. Runs after seed.sql.
BEGIN;
CREATE FUNCTION pg_temp.u(n int) RETURNS uuid LANGUAGE sql AS $$ SELECT ('10000000-0000-4000-8000-' || lpad(n::text, 12, '0'))::uuid $$;
CREATE FUNCTION pg_temp.o(n int) RETURNS uuid LANGUAGE sql AS $$ SELECT ('20000000-0000-4000-8000-' || lpad(n::text, 12, '0'))::uuid $$;
CREATE FUNCTION pg_temp.t(n int) RETURNS uuid LANGUAGE sql AS $$ SELECT ('30000000-0000-4000-8000-' || lpad(n::text, 12, '0'))::uuid $$;

-- 31: approved minor on foot with verified guardian consent.
INSERT INTO users (id, phone, role, full_name, phone_verified, password_hash, referral_code, birth_date)
VALUES (pg_temp.u(31), '09000000031', 'courier', 'نوجوان تأییدشده', true, crypt(:'pw', gen_salt('bf', 10)), 'STG31', (now() - interval '17 years')::date);
INSERT INTO terms_acceptances (user_id, terms_version_id, ip_address) VALUES (pg_temp.u(31), '40000000-0000-4000-8000-000000000002', '127.0.0.1');
INSERT INTO courier_profiles (user_id, tier, kyc_status, national_id_number, national_id_photo_url, national_id_back_url,
  birth_cert_photo_url, selfie_photo_url, liveness_video_url, approved_by, approved_at, in_person_verified, is_online, current_location, last_seen_at)
SELECT pg_temp.u(31), 'on_foot', 'approved', '0012345671', m || 'national_front.png', m || 'national_back.png', m || 'birth_cert.png',
  m || 'selfie.png', m || 'liveness.webm', pg_temp.u(1), now() - interval '2 days', true, true,
  ST_SetSRID(ST_MakePoint(51.3920, 35.7012), 4326)::geography, now()
FROM (SELECT '/api/courier/media/' || pg_temp.u(31) || '/' AS m) x;
INSERT INTO guardian_consents (user_id, guardian_full_name, guardian_national_id, guardian_mobile, otp_verified, letter_url)
VALUES (pg_temp.u(31), 'ولی تأییدشده', '0012345679', '09000000098', true, '/api/courier/media/' || pg_temp.u(31) || '/guardian_letter_1.png');
INSERT INTO courier_vehicles (courier_id, tier, title, color, capacity_kg, is_active) VALUES (pg_temp.u(31), 'on_foot', 'پیاده', '', 7, true);

-- 16 price raised after payment, 17 payment still unanswered, 18 unanswered and
-- handed to an admin, 19 cancelled after payment (refund due).
INSERT INTO orders (id, order_number, customer_id, courier_id, tier, origin_address, origin_lat, origin_lng,
  destination_address, dest_lat, dest_lng, walking_distance_m, parcel_description, declared_weight_kg,
  quoted_price, final_price, status, payment_method, payment_status, paid_amount, pricing_rule_id,
  recipient_name, recipient_phone, paid_by, matched_at, picked_up_at, cancelled_at, cancellation_reason, created_at)
SELECT pg_temp.o(v.n), (90000000 + v.n)::text, pg_temp.u(v.cust), CASE WHEN v.cour IS NOT NULL THEN pg_temp.u(v.cour) END, v.tier::courier_tier,
  'تهران، میدان انقلاب، کوچهٔ آزمایشی، پلاک ' || v.n, 35.7008, 51.3911,
  'تهران، میدان ولیعصر، خیابان نمونه، پلاک ' || (v.n + 20), 35.7118, 51.4070, 1900, v.parcel, 3,
  v.price, v.final, v.st::order_status, 'online', v.pay::payment_status, v.paid, p.id,
  'گیرندهٔ نمونه', '09000000090', 'sender',
  now() - interval '10 min', CASE WHEN v.st = 'in_transit' THEN now() - interval '5 min' END,
  CASE WHEN v.st = 'cancelled' THEN now() - interval '2 min' END, CASE WHEN v.st = 'cancelled' THEN 'انصراف فرستنده' END,
  now() - interval '15 min'
FROM (VALUES
  (16, 11, 31,        'on_foot',    'سفارش با افزایش قیمت',  52800,  67000,     'in_transit', 'paid',    52800),
  (17, 11, 22,        'hand_cart',  'پرداخت نامشخص',         88500,  NULL::int, 'matched',    'pending', NULL::int),
  (18, 12, 21,        'four_wheel', 'پرداخت نیازمند بررسی',  124200, NULL,      'matched',    'pending', NULL),
  (19, 11, NULL::int, 'on_foot',    'سفارش لغوشدهٔ پرداختی', 52800,  NULL,      'cancelled',  'paid',    52800)
) AS v(n, cust, cour, tier, parcel, price, final, st, pay, paid)
JOIN pricing_rules p ON p.tier = v.tier::courier_tier;

-- next_check_at far ahead (17) or empty (18) keeps the sweeper from settling them.
INSERT INTO payments (order_id, user_id, authority, amount, status, ref_id, purpose, verified_at, unknown_since, check_attempts, next_check_at) VALUES
 (pg_temp.o(16), pg_temp.u(11), 'STAGING-AUTH-16', 52800,  'verified', '70000016', 'order', now() - interval '9 min', NULL, 0, NULL),
 (pg_temp.o(17), pg_temp.u(11), 'STAGING-AUTH-17', 88500,  'pending',  NULL,       'order', NULL, now() - interval '3 min', 1, now() + interval '30 days'),
 (pg_temp.o(18), pg_temp.u(12), 'STAGING-AUTH-18', 124200, 'pending',  NULL,       'order', NULL, now() - interval '2 hours', 10, NULL),
 (pg_temp.o(19), pg_temp.u(11), 'STAGING-AUTH-19', 52800,  'verified', '70000019', 'order', now() - interval '8 min', NULL, 0, NULL);

INSERT INTO support_tickets (id, user_id, subject, status, priority, kind, payload) VALUES
 (pg_temp.t(7), pg_temp.u(11), 'بازگشت وجه سفارش 90000019', 'open', 'high', 'refund',
  jsonb_build_object('orderId', pg_temp.o(19), 'orderNumber', '90000019', 'amount', 52800)),
 (pg_temp.t(8), pg_temp.u(12), 'بررسی پرداخت سفارش 90000018', 'open', 'high', 'payment_check',
  jsonb_build_object('orderId', pg_temp.o(18), 'orderNumber', '90000018', 'amount', 124200, 'authority', 'STAGING-AUTH-18'));
INSERT INTO ticket_messages (ticket_id, sender_id, sender_role, message)
SELECT id, user_id, 'user', subject || ' (ثبت خودکار).' FROM support_tickets WHERE id IN (pg_temp.t(7), pg_temp.t(8));
COMMIT;

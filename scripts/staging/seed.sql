-- Synthetic staging data. Every name, phone and number here is invented.
-- psql var: pw (shared password).
BEGIN;
CREATE FUNCTION pg_temp.u(n int) RETURNS uuid LANGUAGE sql AS $$ SELECT ('10000000-0000-4000-8000-' || lpad(n::text, 12, '0'))::uuid $$;
CREATE FUNCTION pg_temp.o(n int) RETURNS uuid LANGUAGE sql AS $$ SELECT ('20000000-0000-4000-8000-' || lpad(n::text, 12, '0'))::uuid $$;
CREATE FUNCTION pg_temp.t(n int) RETURNS uuid LANGUAGE sql AS $$ SELECT ('30000000-0000-4000-8000-' || lpad(n::text, 12, '0'))::uuid $$;
CREATE FUNCTION pg_temp.media(n int, f text) RETURNS text LANGUAGE sql AS $$ SELECT '/api/courier/media/' || pg_temp.u(n) || '/' || f $$;

-- 1 admin; 11-13 customers (13 has nothing: empty states); 21-30 couriers.
INSERT INTO users (id, phone, role, full_name, phone_verified, password_hash, referral_code)
SELECT pg_temp.u(n), phone, role::user_role, name, true, crypt(:'pw', gen_salt('bf', 10)), 'STG' || n
FROM (VALUES
  (1,  '09000000001', 'admin',    'مدیر آزمایشی'),
  (11, '09000000011', 'customer', 'سارا نمونه'),
  (12, '09000000012', 'customer', 'رضا آزمون'),
  (13, '09000000013', 'customer', 'مشتری تازه'),
  (21, '09000000021', 'courier',  'علی گاری‌دار'),
  (22, '09000000022', 'courier',  'مریم چرخ‌دستی'),
  (23, '09000000023', 'courier',  'حسن دوچرخه‌سوار'),
  (24, '09000000024', 'courier',  'نرگس پیاده'),
  (25, '09000000025', 'courier',  'کاوه در انتظار'),
  (26, '09000000026', 'courier',  'لیلا ردشده'),
  (27, '09000000027', 'courier',  'امید حضوری'),
  (28, '09000000028', 'courier',  'بدون مدارک'),
  (29, '09000000029', 'courier',  'نوجوان در انتظار'),
  (30, '09000000030', 'courier',  'سفیر بی‌سفارش')
) AS v(n, phone, role, name);
UPDATE users SET birth_date = (now() - interval '16 years')::date WHERE id = pg_temp.u(29);

INSERT INTO pricing_rules (tier, base_fee, per_km_rate, min_fee, weight_surcharge_threshold, weight_surcharge_per_kg, set_by_admin_id)
SELECT t::courier_tier, b, k, m, th, kg, pg_temp.u(1) FROM (VALUES
  ('on_foot', 30000, 12000, 40000, 5, 3000), ('two_wheel', 40000, 10000, 50000, 15, 2000),
  ('hand_cart', 60000, 15000, 80000, 50, 1500), ('four_wheel', 90000, 18000, 120000, 150, 1000)
) AS v(t, b, k, m, th, kg);
INSERT INTO commission_rules (tier, commission_type, commission_value, set_by_admin_id)
SELECT t::courier_tier, ct::commission_type, cv, pg_temp.u(1) FROM (VALUES
  ('on_foot', 'percentage', 12), ('two_wheel', 'percentage', 15), ('hand_cart', 'percentage', 15), ('four_wheel', 'flat', 20000)
) AS v(t, ct, cv);

INSERT INTO terms_versions (id, role, version, content, is_published, published_at, created_by) VALUES
 ('40000000-0000-4000-8000-000000000001', 'customer', '1.0', E'قوانین آزمایشی فرستنده\n۱. این متن فقط برای محیط آزمایشی است.\n۲. بسته نباید شامل اقلام ممنوع باشد.\n۳. وزن بسته را درست وارد کنید.', true, now() - interval '30 days', pg_temp.u(1)),
 ('40000000-0000-4000-8000-000000000002', 'courier', '1.0', E'قوانین آزمایشی سفیر\n۱. این متن فقط برای محیط آزمایشی است.\n۲. بسته را سالم تحویل دهید.\n۳. اختلاف وزن را پیش از حرکت ثبت کنید.', true, now() - interval '30 days', pg_temp.u(1));
INSERT INTO terms_acceptances (user_id, terms_version_id, ip_address)
SELECT pg_temp.u(n), ('40000000-0000-4000-8000-00000000000' || CASE WHEN n < 20 THEN 1 ELSE 2 END)::uuid, '127.0.0.1'
FROM unnest(ARRAY[11,12,21,22,23,24,25,26,27,30]) n;

INSERT INTO courier_profiles (user_id, tier, kyc_status, national_id_number, national_id_photo_url, national_id_back_url,
  birth_cert_photo_url, selfie_photo_url, liveness_video_url, vehicle_photo_url, vehicle_notes, rejection_reason,
  approved_by, approved_at, in_person_verified, is_online, current_location, last_seen_at, total_trips, rating, card_number, sheba)
SELECT pg_temp.u(n), tier::courier_tier, st::kyc_status, '001234567' || (n % 10),
  pg_temp.media(n, 'national_front.png'), pg_temp.media(n, 'national_back.png'), pg_temp.media(n, 'birth_cert.png'),
  pg_temp.media(n, 'selfie.png'), pg_temp.media(n, 'liveness.webm'),
  CASE WHEN tier <> 'on_foot' THEN pg_temp.media(n, 'vehicle.png') END, 'وسیلهٔ آزمایشی',
  CASE WHEN st = 'rejected' THEN 'تصویر کارت ملی خوانا نیست' END,
  CASE WHEN st = 'approved' THEN pg_temp.u(1) END, CASE WHEN st = 'approved' THEN now() - interval '20 days' END,
  st = 'approved', st = 'approved',
  CASE WHEN st = 'approved' THEN ST_SetSRID(ST_MakePoint(51.3890 + (n-21)*0.002, 35.6997 + (n-21)*0.001), 4326)::geography END,
  CASE WHEN st = 'approved' THEN now() END,
  CASE WHEN st = 'approved' AND n <> 30 THEN 7 ELSE 0 END, CASE WHEN st = 'approved' AND n <> 30 THEN 4.80 END,
  CASE WHEN st = 'approved' AND n <> 30 THEN '6037991234567893' END,
  CASE WHEN st = 'approved' AND n <> 30 THEN 'IR820540102680020817909002' END
FROM (VALUES
  (21,'four_wheel','approved'), (22,'hand_cart','approved'), (23,'two_wheel','approved'), (24,'on_foot','approved'),
  (25,'two_wheel','pending'), (26,'on_foot','rejected'), (27,'hand_cart','needs_in_person_review'),
  (29,'on_foot','pending'), (30,'on_foot','approved')
) AS v(n, tier, st);
INSERT INTO guardian_consents (user_id, guardian_full_name, guardian_national_id, guardian_mobile, otp_verified, letter_url)
VALUES (pg_temp.u(29), 'ولی آزمایشی', '0012345679', '09000000099', true, pg_temp.media(29, 'guardian_letter_1.png'));

INSERT INTO courier_vehicles (courier_id, tier, title, color, capacity_kg, is_active)
SELECT user_id, tier, CASE tier WHEN 'four_wheel' THEN 'گاری' WHEN 'hand_cart' THEN 'چرخ‌دستی' WHEN 'two_wheel' THEN 'دوچرخه' ELSE 'پیاده' END,
  'آبی', CASE tier WHEN 'four_wheel' THEN 200 WHEN 'hand_cart' THEN 80 WHEN 'two_wheel' THEN 20 ELSE 7 END, true
FROM courier_profiles;
INSERT INTO courier_vehicle_photos (vehicle_id, url)
SELECT v.id, '/api/courier/media/' || v.courier_id || '/vehicle.png' FROM courier_vehicles v WHERE v.tier <> 'on_foot';
INSERT INTO courier_vehicles (courier_id, tier, title, color, capacity_kg, is_active)
VALUES (pg_temp.u(21), 'two_wheel', 'دوچرخهٔ دوم', 'سبز', 15, false);
INSERT INTO courier_preferences (user_id, radius_m, pref_origin_label, pref_origin_lat, pref_origin_lng)
VALUES (pg_temp.u(21), 5000, 'میدان انقلاب', 35.7008, 51.3911);

-- Orders. 1-4 placed (one per tier, radar), 5-9 active, 10-14 finished, 15 cancelled.
INSERT INTO orders (id, order_number, customer_id, courier_id, tier, origin_address, origin_lat, origin_lng,
  destination_address, dest_lat, dest_lng, walking_distance_m, parcel_description, declared_weight_kg,
  quoted_price, final_price, status, payment_method, payment_status, pricing_rule_id, commission_rule_id,
  commission_amount, courier_payout, recipient_name, recipient_phone, paid_by,
  matched_at, picked_up_at, delivered_at, cancelled_at, cancellation_reason, created_at)
SELECT pg_temp.o(v.n), (90000000 + v.n)::text, pg_temp.u(v.cust), CASE WHEN v.cour IS NOT NULL THEN pg_temp.u(v.cour) END, v.tier::courier_tier,
  'تهران، میدان انقلاب، کوچهٔ آزمایشی، پلاک ' || v.n, 35.7008, 51.3911,
  'تهران، میدان ولیعصر، خیابان نمونه، پلاک ' || (v.n + 20), 35.7118, 51.4070, 1900, v.parcel, v.kg,
  v.price, v.final, v.st::order_status, v.method::payment_method, v.pay::payment_status, p.id,
  CASE WHEN v.payout IS NOT NULL THEN c.id END, v.price - v.payout, v.payout,
  'گیرندهٔ نمونه', '09000000090', v.paid_by,
  CASE WHEN v.cour IS NOT NULL THEN now() - v.age + interval '5 min' END,
  CASE WHEN v.st IN ('picked_up','weight_dispute_pending','in_transit','delivered','paid','closed') THEN now() - v.age + interval '15 min' END,
  CASE WHEN v.st IN ('delivered','paid','closed') THEN now() - v.age + interval '45 min' END,
  CASE WHEN v.st = 'cancelled' THEN now() - v.age + interval '3 min' END,
  CASE WHEN v.st = 'cancelled' THEN 'انصراف فرستنده' END, now() - v.age
FROM (VALUES
  (1, 11, NULL::int, 'on_foot',    'مدارک اداری',        1.0,  52800,  NULL::int, 'placed',                  NULL::text, 'pending', NULL::int, 'sender',    interval '4 min'),
  (2, 11, NULL,      'two_wheel',  'بستهٔ کتاب',          8.0,  59000,  NULL,      'placed',                  NULL,       'pending', NULL,      'sender',    interval '8 min'),
  (3, 12, NULL,      'hand_cart',  'کارتن لوازم خانه',    40.0, 88500,  NULL,      'placed',                  NULL,       'pending', NULL,      'recipient', interval '12 min'),
  (4, 12, NULL,      'four_wheel', 'طاقهٔ پارچه',         120.0,124200, NULL,      'placed',                  NULL,       'pending', NULL,      'sender',    interval '16 min'),
  (5, 11, 21,        'four_wheel', 'وسایل مغازه',        90.0, 124200, NULL,      'matched',                 NULL,       'pending', NULL,      'sender',    interval '20 min'),
  (6, 12, 22,        'hand_cart',  'دو کارتن میوه',       35.0, 88500,  NULL,      'picked_up',               'cash',     'pending', NULL,      'recipient', interval '30 min'),
  (7, 11, 23,        'two_wheel',  'قطعات رایانه',        9.0,  59000,  NULL,      'weight_dispute_pending',  NULL,       'pending', NULL,      'sender',    interval '35 min'),
  (8, 11, 24,        'on_foot',    'داروخانه',            2.0,  52800,  NULL,      'in_transit',              'online',   'paid',    NULL,      'sender',    interval '40 min'),
  (9, 12, 21,        'four_wheel', 'مبل تک‌نفره',          60.0, 124200, NULL,      'matched',                 'online',   'pending', NULL,      'sender',    interval '45 min'),
  (10,11, 21,        'four_wheel', 'یخچال کوچک',          70.0, 124200, 124200,    'delivered',               NULL,       'pending', 104200,    'sender',    interval '1 day'),
  (11,11, 22,        'hand_cart',  'گلدان‌ها',             30.0, 88500,  88500,     'delivered',               'cash',     'paid',    75225,     'sender',    interval '2 days'),
  (12,11, 23,        'two_wheel',  'لباس',                4.0,  59000,  59000,     'paid',                    'online',   'paid',    50150,     'sender',    interval '3 days'),
  (13,12, 24,        'on_foot',    'کلید و سند',          0.5,  52800,  52800,     'closed',                  'cash',     'paid',    46464,     'sender',    interval '6 days'),
  (14,11, 21,        'four_wheel', 'کیسه‌های برنج',        100.0,124200, 138000,    'closed',                  'online',   'paid',    118000,    'sender',    interval '9 days'),
  (15,11, NULL,      'on_foot',    'بستهٔ لغوشده',        1.0,  52800,  NULL,      'cancelled',               NULL,       'pending', NULL,      'sender',    interval '5 days')
) AS v(n, cust, cour, tier, parcel, kg, price, final, st, method, pay, payout, paid_by, age)
JOIN pricing_rules p ON p.tier = v.tier::courier_tier
JOIN commission_rules c ON c.tier = v.tier::courier_tier;

INSERT INTO weight_disputes (order_id, original_weight_kg, flagged_weight_kg, original_price, revised_price, customer_decision, decided_at, flagged_by) VALUES
 (pg_temp.o(7), 9.0, 19.0, 59000, 67000, 'pending', NULL, pg_temp.u(23)),
 (pg_temp.o(14), 100.0, 170.0, 124200, 138000, 'accepted', now() - interval '9 days', pg_temp.u(21));

INSERT INTO courier_locations (courier_id, order_id, lat, lng, heading, speed, accuracy, battery_level, recorded_at)
SELECT o.courier_id, o.id, 35.7040 + i*0.001, 51.3950 + i*0.0015, 45, 1.3, 8, 80, now() - ((5-i) || ' minutes')::interval
FROM orders o, generate_series(0, 4) i WHERE o.status IN ('matched','picked_up','in_transit','weight_dispute_pending');

INSERT INTO order_messages (order_id, sender_id, sender_role, message, created_at)
SELECT pg_temp.o(n), pg_temp.u(s), r, m, now() - (age || ' minutes')::interval FROM (VALUES
  (8, 11, 'customer', 'سلام، کی می‌رسید؟', 12), (8, 24, 'courier', 'ده دقیقهٔ دیگر جلوی در هستم.', 10),
  (8, 11, 'customer', 'ممنون. زنگ دوم را بزنید.', 9), (5, 21, 'courier', 'در راه مبدأ هستم.', 3)
) AS v(n, s, r, m, age);

INSERT INTO payments (order_id, user_id, authority, amount, status, ref_id, purpose, verified_at) VALUES
 (pg_temp.o(8),  pg_temp.u(11), 'STAGING-AUTH-8',  52800,  'verified', '70000008', 'order', now()),
 (pg_temp.o(12), pg_temp.u(11), 'STAGING-AUTH-12', 59000,  'verified', '70000012', 'order', now() - interval '3 days'),
 (pg_temp.o(14), pg_temp.u(11), 'STAGING-AUTH-14', 138000, 'verified', '70000014', 'order', now() - interval '9 days'),
 (pg_temp.o(10), pg_temp.u(11), 'STAGING-AUTH-10', 124200, 'failed',   NULL, 'order', NULL),
 (pg_temp.o(9),  pg_temp.u(12), 'STAGING-AUTH-9',  124200, 'pending',  NULL, 'order', NULL),
 (NULL,          pg_temp.u(11), 'STAGING-AUTH-TOP',50000,  'cancelled',NULL, 'topup', NULL);

INSERT INTO wallets (user_id, balance) SELECT pg_temp.u(n), b FROM (VALUES (11, 45000), (12, 0), (21, 222200), (22, 75225), (23, 50150), (24, 0)) v(n, b);
INSERT INTO wallet_transactions (wallet_id, type, amount, description, order_id, reference_id, created_at)
SELECT w.id, v.type, v.amount, v.d, CASE WHEN v.o IS NOT NULL THEN pg_temp.o(v.o) END, v.ref, now() - (v.days || ' days')::interval
FROM (VALUES
  (11, 'credit', 45000, 'پاداش دعوت', NULL::int, 'referral:staging-11', 4),
  (21, 'credit', 104200, 'درآمد سفر ۹۰۰۰۰۰۱۰', 10, 'earn:' || pg_temp.o(10), 1),
  (21, 'credit', 118000, 'درآمد سفر ۹۰۰۰۰۰۱۴', 14, 'earn:' || pg_temp.o(14), 9),
  (22, 'credit', 75225, 'درآمد سفر آزمایشی', 11, 'earn:' || pg_temp.o(11), 2),
  (23, 'credit', 50150, 'درآمد سفر ۹۰۰۰۰۰۱۲', 12, 'earn:' || pg_temp.o(12), 3)
) AS v(n, type, amount, d, o, ref, days) JOIN wallets w ON w.user_id = pg_temp.u(v.n);

INSERT INTO support_tickets (id, user_id, subject, status, priority, kind, payload, created_at) VALUES
 (pg_temp.t(1), pg_temp.u(11), 'تأخیر در تحویل', 'open', 'high', 'support', NULL, now() - interval '2 hours'),
 (pg_temp.t(2), pg_temp.u(11), 'سؤال دربارهٔ پرداخت', 'answered', 'medium', 'support', NULL, now() - interval '2 days'),
 (pg_temp.t(3), pg_temp.u(21), 'درخواست تسویه حساب', 'open', 'medium', 'payout', '{"amount":100000,"cardNumber":"6037991234567893","sheba":"IR820540102680020817909002"}', now() - interval '1 day'),
 (pg_temp.t(4), pg_temp.u(12), 'تغییر شمارهٔ موبایل', 'open', 'medium', 'phone_change', '{"newPhone":"09000000092"}', now() - interval '3 hours'),
 (pg_temp.t(5), pg_temp.u(21), 'مشکل نقشه', 'closed', 'low', 'support', NULL, now() - interval '8 days'),
 (pg_temp.t(6), pg_temp.u(22), 'تغییر شمارهٔ سفیر', 'open', 'medium', 'phone_change', '{"newPhone":"09000000093"}', now() - interval '5 hours');
INSERT INTO ticket_messages (ticket_id, sender_id, sender_role, message, created_at)
SELECT id, user_id, 'user', subject || ' — متن آزمایشی تیکت.', created_at FROM support_tickets;
INSERT INTO ticket_messages (ticket_id, sender_id, sender_role, message) VALUES
 (pg_temp.t(1), pg_temp.u(1), 'admin', 'تأخیر ثبت شد. امروز پیگیری می‌کنیم. (آزمایشی)'),
 (pg_temp.t(2), pg_temp.u(1), 'admin', 'پرداخت شما ثبت شده است.'),
 (pg_temp.t(5), pg_temp.u(1), 'admin', 'مشکل برطرف شد.');

INSERT INTO notifications (id, category, target_audience, title, message, sent_by, sent_at) VALUES
 ('50000000-0000-4000-8000-000000000001','operational','all','به‌روزرسانی سامانه','امشب سامانه چند دقیقه در دسترس نیست. (آزمایشی)', pg_temp.u(1), now() - interval '1 day'),
 ('50000000-0000-4000-8000-000000000002','promotional','customers','تخفیف آزمایشی','این یک اعلان تبلیغاتی آزمایشی است.', pg_temp.u(1), now() - interval '3 days'),
 ('50000000-0000-4000-8000-000000000003','operational','couriers','یادآوری ایمنی','هنگام حمل بار مراقب باشید. (آزمایشی)', pg_temp.u(1), now() - interval '2 days'),
 ('50000000-0000-4000-8000-000000000004','operational','all','نگهداری سامانه','فردا صبح برای چند دقیقه نگهداری می‌شود. (آزمایشی)', pg_temp.u(1), now() - interval '6 hours'),
 ('50000000-0000-4000-8000-000000000005','operational','customers','وضعیت سفارش‌ها','سفارش‌های شما در مسیر پیگیری هستند. (آزمایشی)', pg_temp.u(1), now() - interval '4 hours');
INSERT INTO user_notifications (notification_id, user_id, is_read)
SELECT n.id, u.id, n.category = 'promotional' FROM notifications n JOIN users u
  ON (n.target_audience = 'all' OR (n.target_audience = 'customers' AND u.role = 'customer') OR (n.target_audience = 'couriers' AND u.role = 'courier'))
WHERE u.id <> pg_temp.u(13) AND u.role <> 'admin';
COMMIT;

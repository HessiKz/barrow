CREATE EXTENSION IF NOT EXISTS pgcrypto;
CREATE EXTENSION IF NOT EXISTS postgis;

-- Enums

CREATE TYPE user_role AS ENUM ('customer','courier','admin');
CREATE TYPE courier_tier AS ENUM ('four_wheel','hand_cart','two_wheel','on_foot');
CREATE TYPE kyc_status AS ENUM ('pending','approved','rejected','needs_in_person_review');
CREATE TYPE order_status AS ENUM ('placed','matched','picked_up','weight_dispute_pending','in_transit','delivered','paid','closed','cancelled');
CREATE TYPE payment_method AS ENUM ('online','cash');
CREATE TYPE payment_status AS ENUM ('pending','paid','failed','refunded');
CREATE TYPE notification_category AS ENUM ('operational','promotional');
CREATE TYPE target_audience AS ENUM ('customers','couriers','all');
CREATE TYPE ticket_status AS ENUM ('open','answered','closed');
CREATE TYPE commission_type AS ENUM ('percentage','flat');
CREATE TYPE otp_purpose AS ENUM ('registration','login');

-- 1. users

CREATE TABLE users (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  phone VARCHAR(11) UNIQUE NOT NULL,
  role user_role NOT NULL DEFAULT 'customer',
  full_name VARCHAR(100),
  is_active BOOLEAN DEFAULT true,
  phone_verified BOOLEAN DEFAULT false,
  created_at TIMESTAMPTZ DEFAULT now()
);

-- 2. courier_profiles

CREATE TABLE courier_profiles (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id UUID UNIQUE NOT NULL REFERENCES users(id),
  tier courier_tier NOT NULL DEFAULT 'on_foot',
  national_id_photo_url TEXT NOT NULL,
  selfie_photo_url TEXT NOT NULL,
  liveness_video_url TEXT,
  national_id_number VARCHAR(10),
  foreign_national_code VARCHAR,
  kyc_status kyc_status DEFAULT 'pending',
  in_person_verified BOOLEAN DEFAULT false,
  approved_by UUID REFERENCES users(id),
  approved_at TIMESTAMPTZ,
  rejection_reason TEXT,
  is_online BOOLEAN DEFAULT false,
  current_location GEOGRAPHY(POINT),
  total_trips INT DEFAULT 0,
  rating DECIMAL(3,2),
  created_at TIMESTAMPTZ DEFAULT now(),
  updated_at TIMESTAMPTZ DEFAULT now()
);

-- 3. pricing_rules

CREATE TABLE pricing_rules (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  tier courier_tier NOT NULL,
  base_fee DECIMAL(10,0) NOT NULL,
  per_km_rate DECIMAL(10,0) NOT NULL,
  min_fee DECIMAL(10,0),
  weight_surcharge_threshold DECIMAL(5,1),
  weight_surcharge_per_kg DECIMAL(10,0),
  effective_date TIMESTAMPTZ DEFAULT now(),
  is_active BOOLEAN DEFAULT true,
  set_by_admin_id UUID NOT NULL REFERENCES users(id),
  created_at TIMESTAMPTZ DEFAULT now()
);

-- 4. commission_rules

CREATE TABLE commission_rules (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  tier courier_tier NOT NULL,
  commission_type commission_type NOT NULL DEFAULT 'percentage',
  commission_value DECIMAL(10,0) NOT NULL,
  effective_date TIMESTAMPTZ DEFAULT now(),
  is_active BOOLEAN DEFAULT true,
  set_by_admin_id UUID NOT NULL REFERENCES users(id),
  created_at TIMESTAMPTZ DEFAULT now()
);

-- 5. orders

CREATE TABLE orders (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  order_number VARCHAR(10) UNIQUE NOT NULL,
  customer_id UUID NOT NULL REFERENCES users(id),
  courier_id UUID REFERENCES users(id),
  tier courier_tier NOT NULL,
  origin_address TEXT NOT NULL,
  origin_lat DECIMAL(10,7) NOT NULL,
  origin_lng DECIMAL(10,7) NOT NULL,
  destination_address TEXT NOT NULL,
  dest_lat DECIMAL(10,7) NOT NULL,
  dest_lng DECIMAL(10,7) NOT NULL,
  walking_distance_m INT,
  parcel_description TEXT NOT NULL,
  declared_weight_kg DECIMAL(5,1) NOT NULL,
  quoted_price DECIMAL(10,0) NOT NULL,
  final_price DECIMAL(10,0),
  status order_status DEFAULT 'placed',
  payment_method payment_method,
  payment_status payment_status DEFAULT 'pending',
  payment_ref_id VARCHAR,
  pricing_rule_id UUID NOT NULL REFERENCES pricing_rules(id),
  commission_rule_id UUID REFERENCES commission_rules(id),
  commission_amount DECIMAL(10,0),
  courier_payout DECIMAL(10,0),
  matched_at TIMESTAMPTZ,
  picked_up_at TIMESTAMPTZ,
  delivered_at TIMESTAMPTZ,
  cancelled_at TIMESTAMPTZ,
  cancellation_reason TEXT,
  created_at TIMESTAMPTZ DEFAULT now(),
  updated_at TIMESTAMPTZ DEFAULT now()
);

-- 6. weight_disputes

CREATE TABLE weight_disputes (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  order_id UUID UNIQUE NOT NULL REFERENCES orders(id),
  original_weight_kg DECIMAL(5,1) NOT NULL,
  flagged_weight_kg DECIMAL(5,1) NOT NULL,
  original_price DECIMAL(10,0) NOT NULL,
  revised_price DECIMAL(10,0) NOT NULL,
  customer_decision VARCHAR DEFAULT 'pending',
  decided_at TIMESTAMPTZ,
  flagged_by UUID NOT NULL REFERENCES users(id),
  created_at TIMESTAMPTZ DEFAULT now()
);

-- 7. courier_locations

CREATE TABLE courier_locations (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  courier_id UUID NOT NULL REFERENCES users(id),
  order_id UUID REFERENCES orders(id),
  lat DECIMAL(10,7) NOT NULL,
  lng DECIMAL(10,7) NOT NULL,
  heading DECIMAL(5,2),
  speed DECIMAL(5,2),
  accuracy DECIMAL(8,2),
  battery_level INT,
  recorded_at TIMESTAMPTZ DEFAULT now()
);

-- 8. notifications

CREATE TABLE notifications (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  category notification_category NOT NULL,
  target_audience target_audience NOT NULL,
  title VARCHAR(200) NOT NULL,
  message TEXT NOT NULL,
  sent_by UUID NOT NULL REFERENCES users(id),
  sent_at TIMESTAMPTZ DEFAULT now()
);

-- 9. user_notifications

CREATE TABLE user_notifications (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  notification_id UUID NOT NULL REFERENCES notifications(id) ON DELETE CASCADE,
  user_id UUID NOT NULL REFERENCES users(id),
  is_read BOOLEAN DEFAULT false,
  read_at TIMESTAMPTZ,
  delivered_at TIMESTAMPTZ DEFAULT now()
);

-- 10. support_tickets

CREATE TABLE support_tickets (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id UUID NOT NULL REFERENCES users(id),
  subject VARCHAR(200) NOT NULL,
  status ticket_status DEFAULT 'open',
  priority VARCHAR DEFAULT 'medium',
  created_at TIMESTAMPTZ DEFAULT now(),
  updated_at TIMESTAMPTZ DEFAULT now()
);

-- 11. ticket_messages

CREATE TABLE ticket_messages (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  ticket_id UUID NOT NULL REFERENCES support_tickets(id) ON DELETE CASCADE,
  sender_id UUID NOT NULL REFERENCES users(id),
  sender_role VARCHAR NOT NULL DEFAULT 'user',
  message TEXT NOT NULL,
  attachment_url TEXT,
  created_at TIMESTAMPTZ DEFAULT now()
);

-- 12. terms_versions

CREATE TABLE terms_versions (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  role user_role NOT NULL,
  version VARCHAR(20) NOT NULL,
  content TEXT NOT NULL,
  is_published BOOLEAN DEFAULT false,
  published_at TIMESTAMPTZ,
  created_by UUID NOT NULL REFERENCES users(id),
  created_at TIMESTAMPTZ DEFAULT now()
);

-- 13. terms_acceptances

CREATE TABLE terms_acceptances (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id UUID NOT NULL REFERENCES users(id),
  terms_version_id UUID NOT NULL REFERENCES terms_versions(id),
  accepted_at TIMESTAMPTZ DEFAULT now(),
  ip_address INET
);

-- 14. otp_codes

CREATE TABLE otp_codes (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  phone VARCHAR(11) NOT NULL,
  code VARCHAR(6) NOT NULL,
  purpose otp_purpose NOT NULL,
  attempts INT DEFAULT 0,
  expires_at TIMESTAMPTZ NOT NULL,
  consumed BOOLEAN DEFAULT false,
  created_at TIMESTAMPTZ DEFAULT now()
);

-- 15. wallets

CREATE TABLE wallets (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id UUID UNIQUE NOT NULL REFERENCES users(id),
  balance DECIMAL(12,0) DEFAULT 0,
  created_at TIMESTAMPTZ DEFAULT now()
);

-- 16. wallet_transactions

CREATE TABLE wallet_transactions (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  wallet_id UUID NOT NULL REFERENCES wallets(id),
  type VARCHAR NOT NULL DEFAULT 'credit',
  amount DECIMAL(12,0) NOT NULL,
  description VARCHAR(200),
  order_id UUID REFERENCES orders(id),
  reference_id VARCHAR,
  created_at TIMESTAMPTZ DEFAULT now()
);

-- Indexes

CREATE INDEX idx_courier_location ON courier_profiles USING GIST (current_location);
CREATE INDEX idx_orders_matching ON orders (status, tier, created_at DESC);
CREATE INDEX idx_courier_locations_lookup ON courier_locations (courier_id, order_id, recorded_at DESC);
CREATE INDEX idx_otp_cleanup ON otp_codes (phone, expires_at);
CREATE INDEX idx_user_notifications ON user_notifications (user_id, is_read);

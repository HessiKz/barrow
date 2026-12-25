ALTER TABLE payments DROP COLUMN IF EXISTS purpose;
ALTER TABLE payments DROP COLUMN IF EXISTS user_id;
-- order_id nullability and enum value 'wallet' are left in place

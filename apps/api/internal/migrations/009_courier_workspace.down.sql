DROP TABLE IF EXISTS courier_preferences;
DROP TABLE IF EXISTS courier_vehicle_photos;
DROP TABLE IF EXISTS courier_vehicles;
ALTER TABLE courier_profiles DROP COLUMN IF EXISTS last_seen_at;

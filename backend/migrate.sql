BEGIN;
ALTER TABLE rooms ADD COLUMN IF NOT EXISTS area_m2 numeric(9,2) CHECK(area_m2 > 0);
ALTER TABLE rooms ADD COLUMN IF NOT EXISTS ceiling_m numeric(6,2) CHECK(ceiling_m > 0);
ALTER TABLE rooms ADD COLUMN IF NOT EXISTS floor_label text NOT NULL DEFAULT '';
ALTER TABLE rooms ADD COLUMN IF NOT EXISTS room_type text NOT NULL DEFAULT 'Sala konferencyjna';
ALTER TABLE rooms ADD COLUMN IF NOT EXISTS amenities text NOT NULL DEFAULT '';
ALTER TABLE reservations ADD COLUMN IF NOT EXISTS attendees integer CHECK(attendees > 0);
ALTER TABLE facilities ADD COLUMN IF NOT EXISTS demo_key text UNIQUE;
COMMIT;

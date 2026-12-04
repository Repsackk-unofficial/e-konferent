CREATE EXTENSION IF NOT EXISTS btree_gist;

CREATE TABLE IF NOT EXISTS facilities (
    id serial PRIMARY KEY,
    name text NOT NULL,
    address text NOT NULL DEFAULT ''
);

CREATE TABLE IF NOT EXISTS users (
    id serial PRIMARY KEY,
    email text UNIQUE NOT NULL,
    password_hash text NOT NULL,
    name text NOT NULL,
    role text NOT NULL CHECK(role IN ('admin','manager','employee','outsider')),
    facility_id int REFERENCES facilities,
    CHECK(role NOT IN ('manager','employee') OR facility_id IS NOT NULL)
);

CREATE TABLE IF NOT EXISTS rooms (
    id serial PRIMARY KEY,
    facility_id int NOT NULL REFERENCES facilities,
    name text NOT NULL,
    capacity int NOT NULL CHECK(capacity>0),
    description text NOT NULL DEFAULT '',
    public boolean NOT NULL DEFAULT false,
    enabled boolean NOT NULL DEFAULT true,
    UNIQUE(facility_id,name)
);

CREATE TABLE IF NOT EXISTS equipment (
    id serial PRIMARY KEY,
    room_id int NOT NULL REFERENCES rooms,
    name text NOT NULL,
    inventory_no text UNIQUE NOT NULL,
    status text NOT NULL DEFAULT 'available' CHECK(status IN ('available','broken','service','retired')),
    mobile boolean NOT NULL DEFAULT false
);

CREATE TABLE IF NOT EXISTS services (
    id serial PRIMARY KEY,
    facility_id int NOT NULL REFERENCES facilities,
    name text NOT NULL,
    price numeric(12,2) NOT NULL DEFAULT 0 CHECK(price>=0)
);

CREATE TABLE IF NOT EXISTS reservations (
    id serial PRIMARY KEY,
    room_id int NOT NULL REFERENCES rooms,
    user_id int NOT NULL REFERENCES users,
    title text NOT NULL,
    start_at timestamptz NOT NULL,
    end_at timestamptz NOT NULL,
    status text NOT NULL DEFAULT 'booked' CHECK(status IN ('booked','checked_in','cancelled','expired','completed')),
    CHECK(end_at>start_at),
    EXCLUDE USING gist(room_id WITH =,tstzrange(start_at,end_at,'[)') WITH &&) WHERE(status IN ('booked','checked_in'))
);

CREATE TABLE IF NOT EXISTS equipment_bookings (
    id serial PRIMARY KEY,
    equipment_id int NOT NULL REFERENCES equipment,
    user_id int NOT NULL REFERENCES users,
    start_at timestamptz NOT NULL,
    end_at timestamptz NOT NULL,
    status text NOT NULL DEFAULT 'booked' CHECK(status IN ('booked','cancelled','completed')),
    CHECK(end_at>start_at),
    EXCLUDE USING gist(equipment_id WITH =,tstzrange(start_at,end_at,'[)') WITH &&) WHERE(status='booked')
);

CREATE TABLE IF NOT EXISTS service_orders (
    id serial PRIMARY KEY,
    reservation_id int NOT NULL REFERENCES reservations,
    service_id int NOT NULL REFERENCES services,
    quantity int NOT NULL CHECK(quantity>0),
    unit_price numeric(12,2) NOT NULL,
    status text NOT NULL DEFAULT 'ordered' CHECK(status IN ('ordered','accepted','done','cancelled'))
);

CREATE INDEX IF NOT EXISTS reservations_user_idx ON reservations(user_id);

CREATE OR REPLACE FUNCTION expire_reservations() RETURNS void LANGUAGE sql AS $$
    UPDATE reservations SET status=CASE WHEN status='booked' AND start_at+interval '15 minutes'<=now() THEN 'expired' WHEN end_at<=now() THEN 'completed' ELSE status END WHERE status IN ('booked','checked_in') AND (end_at<=now() OR (status='booked' AND start_at+interval '15 minutes'<=now()));

    UPDATE equipment_bookings SET status='completed' WHERE status='booked' AND end_at<=now();

    UPDATE service_orders SET status='cancelled' WHERE status IN ('ordered','accepted') AND reservation_id IN (SELECT id FROM reservations WHERE status IN ('cancelled','expired'));
$$;

DO $$
DECLARE t text;
BEGIN
    FOREACH t IN ARRAY ARRAY['facilities','users','rooms','equipment','services','reservations','equipment_bookings','service_orders'] LOOP
        EXECUTE format('ALTER TABLE %I ENABLE ROW LEVEL SECURITY',t);
    END LOOP;
END $$;

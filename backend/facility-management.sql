BEGIN;
CREATE TABLE IF NOT EXISTS public.facility_logos (
    facility_id integer PRIMARY KEY REFERENCES public.facilities(id) ON DELETE CASCADE,
    mime text NOT NULL CHECK(mime IN ('image/jpeg','image/png','image/webp')),
    content bytea NOT NULL CHECK(octet_length(content) BETWEEN 1 AND 1572864),
    updated_at timestamptz NOT NULL DEFAULT now()
);
CREATE TABLE IF NOT EXISTS public.room_photos (
    id serial PRIMARY KEY,
    room_id integer NOT NULL REFERENCES public.rooms(id) ON DELETE CASCADE,
    mime text NOT NULL CHECK(mime IN ('image/jpeg','image/png','image/webp')),
    content bytea NOT NULL CHECK(octet_length(content) BETWEEN 1 AND 1572864),
    caption text NOT NULL DEFAULT '',
    created_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS room_photos_room_idx ON public.room_photos(room_id,id);
CREATE TABLE IF NOT EXISTS public.maintenance_reports (
    id serial PRIMARY KEY,
    facility_id integer NOT NULL REFERENCES public.facilities(id) ON DELETE CASCADE,
    equipment_id integer REFERENCES public.equipment(id) ON DELETE SET NULL,
    room_name text NOT NULL,
    equipment_name text NOT NULL,
    inventory_no text NOT NULL,
    reporter_id integer,
    reporter_name text NOT NULL,
    description text NOT NULL CHECK(length(description) BETWEEN 1 AND 2000),
    priority text NOT NULL DEFAULT 'normal' CHECK(priority IN ('low','normal','urgent')),
    status text NOT NULL DEFAULT 'open' CHECK(status IN ('open','in_progress','resolved','dismissed')),
    resolution text NOT NULL DEFAULT '',
    created_at timestamptz NOT NULL DEFAULT now(),
    updated_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS maintenance_scope_idx ON public.maintenance_reports(facility_id,status,created_at DESC);
CREATE INDEX IF NOT EXISTS maintenance_reporter_idx ON public.maintenance_reports(reporter_id,created_at DESC);
CREATE TABLE IF NOT EXISTS public.audit_events (
    id bigserial PRIMARY KEY,
    actor_id integer,
    actor_name text NOT NULL,
    actor_role text NOT NULL,
    facility_id integer,
    action text NOT NULL,
    target text NOT NULL,
    created_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS audit_scope_idx ON public.audit_events(facility_id,created_at DESC);
ALTER TABLE public.facility_logos ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.room_photos ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.maintenance_reports ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.audit_events ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.facility_logos, public.room_photos, public.maintenance_reports, public.audit_events FROM anon, authenticated;
COMMIT;

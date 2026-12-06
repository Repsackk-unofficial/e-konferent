BEGIN;
ALTER TABLE public.rooms ADD COLUMN IF NOT EXISTS hourly_rate numeric(10,2) CHECK (hourly_rate >= 0);
UPDATE public.rooms SET hourly_rate = greatest(50, ceil((capacity * 3 + coalesce(area_m2,0) * 0.8)/10.0)*10) WHERE public AND hourly_rate IS NULL;
ALTER TABLE public.reservations ADD COLUMN IF NOT EXISTS rental_rate numeric(10,2) NOT NULL DEFAULT 0;
ALTER TABLE public.reservations ADD COLUMN IF NOT EXISTS rental_cost numeric(14,2) NOT NULL DEFAULT 0;
CREATE OR REPLACE FUNCTION public.set_room_rental_price() RETURNS trigger LANGUAGE plpgsql SET search_path = public, pg_temp AS $$
DECLARE rm public.rooms%ROWTYPE; member_facility integer; member_role text;
BEGIN
 SELECT * INTO STRICT rm FROM public.rooms WHERE id=NEW.room_id FOR SHARE;
 SELECT facility_id, role::text INTO STRICT member_facility, member_role FROM public.users WHERE id=NEW.user_id FOR SHARE;
 IF member_facility IS NOT NULL AND member_facility=rm.facility_id AND member_role IN ('manager','employee','admin') THEN
   NEW.rental_rate := 0;
 ELSE
   IF NOT rm.public THEN RAISE EXCEPTION 'External booking requires a public room' USING ERRCODE='23514'; END IF;
   IF rm.hourly_rate IS NULL THEN RAISE EXCEPTION 'Room rental price is not configured' USING ERRCODE='23514'; END IF;
   NEW.rental_rate := rm.hourly_rate;
 END IF;
 NEW.rental_cost := round(NEW.rental_rate * extract(epoch FROM (NEW.end_at-NEW.start_at))/3600,2);
 RETURN NEW;
END; $$;
DROP TRIGGER IF EXISTS room_rental_price_insert ON public.reservations;
CREATE TRIGGER room_rental_price_insert BEFORE INSERT ON public.reservations FOR EACH ROW EXECUTE FUNCTION public.set_room_rental_price();
COMMIT;

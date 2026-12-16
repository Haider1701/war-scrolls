-- Party marker on the world map: the DM marks where the party is on a campaign map,
-- and players see it as a small map in the corner of their journal (a minimap).
-- Needs the World Map tables (campaign_maps).
--
--  * One marker per map, stored on the map row. Only the DM can change it, because
--    only the DM can update campaign_maps ("DM manages campaign maps"). Players can
--    read it only on the map the DM has shared ("Members view active campaign maps").
--  * The database stamps when the marker last moved.

ALTER TABLE public.campaign_maps ADD COLUMN IF NOT EXISTS party_x double precision;
ALTER TABLE public.campaign_maps ADD COLUMN IF NOT EXISTS party_y double precision;
ALTER TABLE public.campaign_maps ADD COLUMN IF NOT EXISTS party_label text NOT NULL DEFAULT '';
ALTER TABLE public.campaign_maps ADD COLUMN IF NOT EXISTS party_moved_at timestamptz;

DO $$ BEGIN
  ALTER TABLE public.campaign_maps ADD CONSTRAINT campaign_maps_party_spot_ok CHECK (
    (party_x IS NULL AND party_y IS NULL)
    OR (party_x BETWEEN 0 AND 100 AND party_y BETWEEN 0 AND 100)
  );
EXCEPTION WHEN duplicate_object THEN NULL; END $$;

DO $$ BEGIN
  ALTER TABLE public.campaign_maps ADD CONSTRAINT campaign_maps_party_label_ok
    CHECK (char_length(party_label) <= 80);
EXCEPTION WHEN duplicate_object THEN NULL; END $$;

CREATE OR REPLACE FUNCTION public.campaign_map_party_stamp()
RETURNS trigger
LANGUAGE plpgsql
SET search_path = public
AS $$
BEGIN
  NEW.party_label := btrim(coalesce(NEW.party_label, ''));
  IF NEW.party_x IS NULL OR NEW.party_y IS NULL THEN
    NEW.party_x := NULL;
    NEW.party_y := NULL;
    NEW.party_moved_at := NULL;
  ELSIF TG_OP = 'INSERT'
     OR NEW.party_x IS DISTINCT FROM OLD.party_x
     OR NEW.party_y IS DISTINCT FROM OLD.party_y THEN
    NEW.party_moved_at := now();
  ELSE
    NEW.party_moved_at := OLD.party_moved_at;
  END IF;
  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS trg_campaign_map_party_stamp ON public.campaign_maps;
CREATE TRIGGER trg_campaign_map_party_stamp
  BEFORE INSERT OR UPDATE ON public.campaign_maps
  FOR EACH ROW EXECUTE FUNCTION public.campaign_map_party_stamp();

-- 0031 DM toolkit: custom monster stat blocks, factions, and revealing hidden DM rolls.
-- Safe to run more than once.

-- ---------------------------------------------------------------------------
-- 1) Custom monsters: the DM's own stat blocks, usable in the encounter builder.
-- ---------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS public.campaign_custom_monsters (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  campaign_id uuid NOT NULL REFERENCES public.campaigns(id) ON DELETE CASCADE,
  name text NOT NULL CHECK (char_length(btrim(name)) BETWEEN 1 AND 80),
  size text NOT NULL DEFAULT 'Medium' CHECK (size IN ('Tiny', 'Small', 'Medium', 'Large', 'Huge', 'Gargantuan')),
  creature_type text NOT NULL DEFAULT 'Monstrosity' CHECK (char_length(creature_type) BETWEEN 1 AND 40),
  challenge_rating text NOT NULL DEFAULT '1' CHECK (challenge_rating ~ '^(0|1/8|1/4|1/2|[1-9]|[12][0-9]|30)$'),
  armor_class smallint NOT NULL DEFAULT 12 CHECK (armor_class BETWEEN 1 AND 40),
  hit_points integer NOT NULL DEFAULT 10 CHECK (hit_points BETWEEN 1 AND 2000),
  speed smallint NOT NULL DEFAULT 30 CHECK (speed BETWEEN 0 AND 300),
  abilities jsonb NOT NULL DEFAULT '{"str":10,"dex":10,"con":10,"int":10,"wis":10,"cha":10}'::jsonb
    CHECK (jsonb_typeof(abilities) = 'object' AND pg_column_size(abilities) <= 500),
  traits text NOT NULL DEFAULT '' CHECK (char_length(traits) <= 3000),
  actions text NOT NULL DEFAULT '' CHECK (char_length(actions) <= 4000),
  notes text NOT NULL DEFAULT '' CHECK (char_length(notes) <= 2000),
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS campaign_custom_monsters_campaign_idx ON public.campaign_custom_monsters(campaign_id, name);
REVOKE ALL ON public.campaign_custom_monsters FROM PUBLIC, anon;
GRANT SELECT, INSERT, UPDATE, DELETE ON public.campaign_custom_monsters TO authenticated;
GRANT ALL ON public.campaign_custom_monsters TO service_role;
ALTER TABLE public.campaign_custom_monsters ENABLE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS "DM manages custom monsters" ON public.campaign_custom_monsters;
CREATE POLICY "DM manages custom monsters" ON public.campaign_custom_monsters FOR ALL TO authenticated
  USING (public.is_campaign_dm(campaign_id)) WITH CHECK (public.is_campaign_dm(campaign_id));
DROP TRIGGER IF EXISTS campaign_custom_monsters_updated_at ON public.campaign_custom_monsters;
CREATE TRIGGER campaign_custom_monsters_updated_at BEFORE UPDATE ON public.campaign_custom_monsters
  FOR EACH ROW EXECUTE FUNCTION public.set_updated_at();

CREATE OR REPLACE FUNCTION public.custom_monster_cap()
RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
BEGIN
  IF (SELECT count(*) FROM public.campaign_custom_monsters WHERE campaign_id = NEW.campaign_id) >= 300 THEN
    RAISE EXCEPTION 'A campaign can hold 300 custom monsters';
  END IF;
  RETURN NEW;
END $$;
REVOKE ALL ON FUNCTION public.custom_monster_cap() FROM PUBLIC, anon, authenticated;
DROP TRIGGER IF EXISTS trg_custom_monster_cap ON public.campaign_custom_monsters;
CREATE TRIGGER trg_custom_monster_cap BEFORE INSERT ON public.campaign_custom_monsters
  FOR EACH ROW EXECUTE FUNCTION public.custom_monster_cap();

-- ---------------------------------------------------------------------------
-- 2) Factions: the DM tracks groups and the party's standing with them.
--    Players see factions the DM marks visible. Secret notes live in their own
--    DM-only table so no column of the shared row can leak them.
-- ---------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS public.campaign_factions (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  campaign_id uuid NOT NULL REFERENCES public.campaigns(id) ON DELETE CASCADE,
  name text NOT NULL CHECK (char_length(btrim(name)) BETWEEN 1 AND 80),
  description text NOT NULL DEFAULT '' CHECK (char_length(description) <= 2000),
  leader text NOT NULL DEFAULT '' CHECK (char_length(leader) <= 80),
  standing smallint NOT NULL DEFAULT 0 CHECK (standing BETWEEN -3 AND 3),
  emblem text NOT NULL DEFAULT '⚑' CHECK (char_length(emblem) BETWEEN 1 AND 8),
  visible_to_players boolean NOT NULL DEFAULT false,
  sort_order integer NOT NULL DEFAULT 0,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS campaign_factions_campaign_idx ON public.campaign_factions(campaign_id, sort_order, name);
REVOKE ALL ON public.campaign_factions FROM PUBLIC, anon;
GRANT SELECT, INSERT, UPDATE, DELETE ON public.campaign_factions TO authenticated;
GRANT ALL ON public.campaign_factions TO service_role;
ALTER TABLE public.campaign_factions ENABLE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS "DM manages factions" ON public.campaign_factions;
CREATE POLICY "DM manages factions" ON public.campaign_factions FOR ALL TO authenticated
  USING (public.is_campaign_dm(campaign_id)) WITH CHECK (public.is_campaign_dm(campaign_id));
DROP POLICY IF EXISTS "Members read visible factions" ON public.campaign_factions;
CREATE POLICY "Members read visible factions" ON public.campaign_factions FOR SELECT TO authenticated
  USING (visible_to_players AND public.is_campaign_member(campaign_id));
DROP TRIGGER IF EXISTS campaign_factions_updated_at ON public.campaign_factions;
CREATE TRIGGER campaign_factions_updated_at BEFORE UPDATE ON public.campaign_factions
  FOR EACH ROW EXECUTE FUNCTION public.set_updated_at();

CREATE TABLE IF NOT EXISTS public.campaign_faction_secrets (
  faction_id uuid PRIMARY KEY REFERENCES public.campaign_factions(id) ON DELETE CASCADE,
  campaign_id uuid NOT NULL REFERENCES public.campaigns(id) ON DELETE CASCADE,
  notes text NOT NULL DEFAULT '' CHECK (char_length(notes) <= 4000),
  updated_at timestamptz NOT NULL DEFAULT now()
);
REVOKE ALL ON public.campaign_faction_secrets FROM PUBLIC, anon;
GRANT SELECT, INSERT, UPDATE, DELETE ON public.campaign_faction_secrets TO authenticated;
GRANT ALL ON public.campaign_faction_secrets TO service_role;
ALTER TABLE public.campaign_faction_secrets ENABLE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS "DM manages faction secrets" ON public.campaign_faction_secrets;
CREATE POLICY "DM manages faction secrets" ON public.campaign_faction_secrets FOR ALL TO authenticated
  USING (public.is_campaign_dm(campaign_id))
  WITH CHECK (public.is_campaign_dm(campaign_id)
    AND EXISTS (SELECT 1 FROM public.campaign_factions f WHERE f.id = faction_id AND f.campaign_id = campaign_faction_secrets.campaign_id));
DROP TRIGGER IF EXISTS campaign_faction_secrets_updated_at ON public.campaign_faction_secrets;
CREATE TRIGGER campaign_faction_secrets_updated_at BEFORE UPDATE ON public.campaign_faction_secrets
  FOR EACH ROW EXECUTE FUNCTION public.set_updated_at();

CREATE OR REPLACE FUNCTION public.faction_cap()
RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
BEGIN
  IF (SELECT count(*) FROM public.campaign_factions WHERE campaign_id = NEW.campaign_id) >= 100 THEN
    RAISE EXCEPTION 'A campaign can hold 100 factions';
  END IF;
  RETURN NEW;
END $$;
REVOKE ALL ON FUNCTION public.faction_cap() FROM PUBLIC, anon, authenticated;
DROP TRIGGER IF EXISTS trg_faction_cap ON public.campaign_factions;
CREATE TRIGGER trg_faction_cap BEFORE INSERT ON public.campaign_factions
  FOR EACH ROW EXECUTE FUNCTION public.faction_cap();

-- ---------------------------------------------------------------------------
-- 3) Hidden rolls: the DM rolls with visibility 'dm' through share_roll (0015).
--    This lets the DM show one of their own hidden rolls to the party later.
--    Players' secret rolls to the DM stay secret: only the DM's own rolls can be revealed.
-- ---------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION public.reveal_dm_roll(_roll_id uuid)
RETURNS boolean LANGUAGE plpgsql VOLATILE SECURITY DEFINER SET search_path = public AS $$
DECLARE r public.campaign_rolls;
BEGIN
  IF auth.uid() IS NULL THEN RAISE EXCEPTION 'Sign in required'; END IF;
  SELECT * INTO r FROM public.campaign_rolls WHERE id = _roll_id;
  IF NOT FOUND OR NOT public.is_campaign_dm(r.campaign_id) OR r.roller_user_id <> auth.uid() THEN
    RAISE EXCEPTION 'Only the DM can reveal their own roll';
  END IF;
  UPDATE public.campaign_rolls SET visibility = 'party' WHERE id = _roll_id;
  RETURN true;
END $$;
REVOKE ALL ON FUNCTION public.reveal_dm_roll(uuid) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.reveal_dm_roll(uuid) TO authenticated;

DO $$ BEGIN
  IF EXISTS (SELECT 1 FROM pg_publication WHERE pubname = 'supabase_realtime')
     AND NOT EXISTS (SELECT 1 FROM pg_publication_tables WHERE pubname = 'supabase_realtime' AND schemaname = 'public' AND tablename = 'campaign_factions') THEN
    ALTER PUBLICATION supabase_realtime ADD TABLE public.campaign_factions;
  END IF;
END $$;

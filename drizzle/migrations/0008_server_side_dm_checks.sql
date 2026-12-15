-- Server-side DM checks and hidden monster HP (Dec 2026).
-- 1) "Game Master mode" (user_preferences.is_gm) is only a screen preference now.
--    Nothing on the server trusts it: the DM AI tools check that the caller is
--    the DM of the campaign they name, in the database itself.
-- 2) Each user can read only their own preferences (they were readable by all).
-- 3) Players can only send a homebrew notification to the DM of a campaign
--    they are in (anyone could notify anyone before).
-- 4) Monster HP, AC and DM notes in combat are no longer readable by players
--    through the database. Players read combat through player_combat_view(),
--    which shows monsters as Healthy / Bloodied / Down unless the DM turns on
--    "Show monster HP" for that fight.
-- 5) New campaign journal entries reach players' screens live.
-- 6) "Show HP numbers to players" off (the default) now hides other players'
--    exact HP in the database too. Players read the party through party_view(),
--    which gives only a percentage for the bar unless the row is their own or
--    the DM turned the numbers on. Live updates reach players through
--    campaign_party_pings, which holds no HP at all.
-- Safe to run twice.

-- ---------------------------------------------------------------------------
-- 1) DM AI usage: checked against campaign ownership, not the GM switch
-- ---------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION public.consume_dm_ai_usage(_campaign_id uuid)
RETURNS integer
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO 'public'
AS $function$
DECLARE
  uid uuid := auth.uid();
  next_count integer;
BEGIN
  IF uid IS NULL THEN RAISE EXCEPTION 'Sign in required'; END IF;
  IF NOT EXISTS (SELECT 1 FROM public.campaigns c WHERE c.id = _campaign_id AND c.dm_user_id = uid) THEN
    RAISE EXCEPTION 'Only the DM of this campaign can use these tools';
  END IF;
  INSERT INTO public.ai_usage (user_id, day, count) VALUES (uid, current_date, 1)
  ON CONFLICT (user_id, day) DO UPDATE SET count = public.ai_usage.count + 1
  WHERE public.ai_usage.count < 20
  RETURNING count INTO next_count;
  RETURN next_count;
END;
$function$;
REVOKE ALL ON FUNCTION public.consume_dm_ai_usage(uuid) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.consume_dm_ai_usage(uuid) TO authenticated;

-- The old version trusted the GM switch. Keep its name (older app builds call
-- it) but require the caller to run at least one campaign instead.
CREATE OR REPLACE FUNCTION public.consume_dm_ai_usage()
RETURNS integer
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO 'public'
AS $function$
DECLARE
  uid uuid := auth.uid();
  next_count integer;
BEGIN
  IF uid IS NULL THEN RAISE EXCEPTION 'Sign in required'; END IF;
  IF NOT EXISTS (SELECT 1 FROM public.campaigns c WHERE c.dm_user_id = uid) THEN
    RAISE EXCEPTION 'Only DMs can use these tools';
  END IF;
  INSERT INTO public.ai_usage (user_id, day, count) VALUES (uid, current_date, 1)
  ON CONFLICT (user_id, day) DO UPDATE SET count = public.ai_usage.count + 1
  WHERE public.ai_usage.count < 20
  RETURNING count INTO next_count;
  RETURN next_count;
END;
$function$;
REVOKE ALL ON FUNCTION public.consume_dm_ai_usage() FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.consume_dm_ai_usage() TO authenticated;

-- ---------------------------------------------------------------------------
-- 2) Preferences are private to their owner
-- ---------------------------------------------------------------------------
DROP POLICY IF EXISTS "Authenticated can view GM flags" ON public.user_preferences;

-- ---------------------------------------------------------------------------
-- 3) Homebrew notifications only go to a DM of one of your campaigns
-- ---------------------------------------------------------------------------
DROP POLICY IF EXISTS "Anyone can insert notification" ON public.gm_notifications;
DROP POLICY IF EXISTS "Players notify their campaign DM" ON public.gm_notifications;
CREATE POLICY "Players notify their campaign DM"
  ON public.gm_notifications FOR INSERT TO authenticated
  WITH CHECK (
    auth.uid() = from_user_id
    AND EXISTS (
      SELECT 1 FROM public.campaigns c
      JOIN public.campaign_members m ON m.campaign_id = c.id
      WHERE c.dm_user_id = gm_notifications.gm_user_id
        AND m.player_user_id = auth.uid()
    )
  );

-- ---------------------------------------------------------------------------
-- 4) Monster HP hidden from players in the database
-- ---------------------------------------------------------------------------
ALTER TABLE public.combat_sessions
  ADD COLUMN IF NOT EXISTS show_monster_hp boolean NOT NULL DEFAULT false;

-- Players no longer read combatant rows directly (that exposed monster HP,
-- AC and the DM's notes). The DM keeps full access through "DM manages combatants".
DROP POLICY IF EXISTS "Members view combatants" ON public.combat_combatants;

CREATE OR REPLACE FUNCTION public.player_combat_view(_session_id uuid)
RETURNS TABLE (
  id uuid,
  name text,
  combatant_type text,
  character_id uuid,
  player_user_id uuid,
  initiative_roll integer,
  is_defeated boolean,
  turn_order integer,
  status_conditions text[],
  concentration_spell text,
  color text,
  hp_current integer,
  hp_max integer,
  hp_temp integer,
  ac integer,
  health text
)
LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public AS $$
  SELECT c.id, c.name, c.combatant_type, c.character_id, c.player_user_id,
         c.initiative_roll, c.is_defeated, c.turn_order, c.status_conditions,
         c.concentration_spell, c.color,
         CASE WHEN show THEN c.hp_current END,
         CASE WHEN show THEN c.hp_max END,
         CASE WHEN show THEN c.hp_temp END,
         CASE WHEN show THEN c.ac END,
         CASE
           WHEN c.is_defeated OR c.hp_current <= 0 THEN 'Down'
           WHEN c.hp_max > 0 AND c.hp_current * 2 <= c.hp_max THEN 'Bloodied'
           ELSE 'Healthy'
         END
  FROM public.combat_sessions s
  JOIN public.combat_combatants c ON c.combat_session_id = s.id
  CROSS JOIN LATERAL (
    SELECT (c.combatant_type = 'player' OR s.show_monster_hp) AS show
  ) v
  WHERE s.id = _session_id
    AND (public.is_campaign_member(s.campaign_id) OR public.is_campaign_dm(s.campaign_id))
  ORDER BY c.turn_order
$$;
REVOKE EXECUTE ON FUNCTION public.player_combat_view(uuid) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.player_combat_view(uuid) TO authenticated;

-- Players can't receive live combatant changes any more, so each change also
-- touches its combat session row, which members can still watch.
CREATE OR REPLACE FUNCTION public.touch_combat_session()
RETURNS trigger
LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
BEGIN
  UPDATE public.combat_sessions
  SET updated_at = now()
  WHERE id = CASE WHEN TG_OP = 'DELETE' THEN OLD.combat_session_id ELSE NEW.combat_session_id END;
  RETURN NULL;
END $$;
REVOKE EXECUTE ON FUNCTION public.touch_combat_session() FROM PUBLIC, anon, authenticated;

DROP TRIGGER IF EXISTS trg_combatants_touch_session ON public.combat_combatants;
CREATE TRIGGER trg_combatants_touch_session
  AFTER INSERT OR UPDATE OR DELETE ON public.combat_combatants
  FOR EACH ROW EXECUTE FUNCTION public.touch_combat_session();

-- ---------------------------------------------------------------------------
-- 5) Live campaign journal for players (RLS still applies to realtime)
-- ---------------------------------------------------------------------------
DO $$
BEGIN
  ALTER PUBLICATION supabase_realtime ADD TABLE public.campaign_journal_entries;
EXCEPTION WHEN duplicate_object THEN NULL;
END $$;

-- ---------------------------------------------------------------------------
-- 6) Party HP numbers hidden from players in the database
-- ---------------------------------------------------------------------------
DROP POLICY IF EXISTS "Party visible to campaign" ON public.party_status;
DROP POLICY IF EXISTS "DM reads party" ON public.party_status;
CREATE POLICY "DM reads party" ON public.party_status FOR SELECT TO authenticated
  USING (public.is_campaign_dm(campaign_id));

CREATE OR REPLACE FUNCTION public.party_view(_campaign_id uuid)
RETURNS SETOF public.party_status
LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public AS $$
  SELECT p.membership_id, p.campaign_id, p.character_id, p.player_user_id, p.name,
         p.class_level, p.image_url,
         CASE WHEN v.exact THEN p.hp_current
              WHEN p.hp_current <= 0 THEN 0
              WHEN p.hp_max <= 0 THEN 100
              ELSE greatest(1, least(100, round(p.hp_current * 100.0 / p.hp_max)::int)) END,
         CASE WHEN v.exact THEN p.hp_max ELSE 100 END,
         CASE WHEN v.exact THEN p.temp_hp ELSE 0 END,
         p.armor_class, p.speed, p.passive_perception, p.passive_investigation, p.passive_insight,
         p.hit_dice, p.con_mod, p.status_conditions, p.concentration_spell,
         p.death_save_successes, p.death_save_failures, p.updated_at
         , p.hit_dice_used, p.hit_dice_total
  FROM public.party_status p
  JOIN public.campaigns c ON c.id = p.campaign_id
  CROSS JOIN LATERAL (
    SELECT (p.player_user_id = auth.uid() OR c.show_party_hp OR c.dm_user_id = auth.uid()) AS exact
  ) v
  WHERE p.campaign_id = _campaign_id
    AND (public.is_campaign_member(_campaign_id) OR public.is_campaign_dm(_campaign_id))
  ORDER BY p.name
$$;
REVOKE EXECUTE ON FUNCTION public.party_view(uuid) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.party_view(uuid) TO authenticated;

CREATE TABLE IF NOT EXISTS public.campaign_party_pings (
  campaign_id uuid PRIMARY KEY REFERENCES public.campaigns(id) ON DELETE CASCADE,
  updated_at timestamptz NOT NULL DEFAULT now()
);
REVOKE ALL ON public.campaign_party_pings FROM anon, authenticated;
GRANT SELECT ON public.campaign_party_pings TO authenticated;
GRANT ALL ON public.campaign_party_pings TO service_role;
ALTER TABLE public.campaign_party_pings ENABLE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS "Campaign reads party pings" ON public.campaign_party_pings;
CREATE POLICY "Campaign reads party pings" ON public.campaign_party_pings FOR SELECT TO authenticated
  USING (public.is_campaign_member(campaign_id) OR public.is_campaign_dm(campaign_id));

CREATE OR REPLACE FUNCTION public.ping_party()
RETURNS trigger
LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE cid uuid := CASE WHEN TG_OP = 'DELETE' THEN OLD.campaign_id ELSE NEW.campaign_id END;
BEGIN
  INSERT INTO public.campaign_party_pings (campaign_id, updated_at) VALUES (cid, now())
  ON CONFLICT (campaign_id) DO UPDATE SET updated_at = now();
  RETURN NULL;
EXCEPTION WHEN foreign_key_violation THEN
  RETURN NULL; -- the campaign itself is being deleted
END $$;
REVOKE EXECUTE ON FUNCTION public.ping_party() FROM PUBLIC, anon, authenticated;

DROP TRIGGER IF EXISTS trg_party_ping ON public.party_status;
CREATE TRIGGER trg_party_ping
  AFTER INSERT OR UPDATE OR DELETE ON public.party_status
  FOR EACH ROW EXECUTE FUNCTION public.ping_party();

DO $$
BEGIN
  ALTER PUBLICATION supabase_realtime ADD TABLE public.campaign_party_pings;
EXCEPTION WHEN duplicate_object THEN NULL;
END $$;

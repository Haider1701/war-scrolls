-- Stability and security fixes (no new features).
--  1) Every table with row security gets the "Verified accounts only" rule (some
--     tables from 0023, 0024 and 0030-0033 were made after that rule and missed it).
--  2) Security-definer functions without a fixed search path get one.
--  3) Joining as co-DM or spectator, AI backstory/portrait counters and the join-code
--     preview need a verified account, like everything else.
--  4) Trigger functions can't be called as RPCs; user_preferences policy is for
--     signed-in accounts only.
--  5) Levels: each class stops at 20 and the total stops at 20, in the database.
--     Ability scores: always 1-30 (two old sheets had 40 and 115; they are set to 30).
--  6) Things that were kept per device move to the account: user_state (key/value
--     per user) and quick-stat rolls (rolled by the database, one set per character).
--  7) Players' darkvision and lights stop at walls: player_sight_walls() gives the
--     walls near what a player can already see.

-- 1) Verified accounts only, on every RLS table that doesn't have it yet.
DO $$
DECLARE t record;
BEGIN
  IF to_regprocedure('public.require_verified_account(regclass)') IS NULL THEN RETURN; END IF;
  FOR t IN
    SELECT c.oid::regclass AS rel
      FROM pg_class c JOIN pg_namespace n ON n.oid = c.relnamespace
     WHERE n.nspname = 'public' AND c.relkind = 'r' AND c.relrowsecurity
       AND c.relname NOT IN ('verified_accounts', 'auth_email_codes')
       AND NOT EXISTS (SELECT 1 FROM pg_policy p
                        WHERE p.polrelid = c.oid AND p.polname = 'Verified accounts only')
  LOOP
    PERFORM public.require_verified_account(t.rel);
  END LOOP;
END $$;
--> statement-breakpoint

-- 2) Fixed search path on every security-definer function in public that lacks one.
DO $$
DECLARE f record;
BEGIN
  FOR f IN
    SELECT p.oid::regprocedure AS sig
      FROM pg_proc p JOIN pg_namespace n ON n.oid = p.pronamespace
     WHERE n.nspname = 'public' AND p.prosecdef
       AND NOT EXISTS (SELECT 1 FROM unnest(coalesce(p.proconfig, '{}')) s WHERE s LIKE 'search_path=%')
  LOOP
    EXECUTE format('ALTER FUNCTION %s SET search_path = public, pg_temp', f.sig);
  END LOOP;
END $$;
--> statement-breakpoint

-- 3) A verified-account check at the start of these functions. The live body is kept
--    as it is; the check goes right after its first BEGIN.
DO $$
DECLARE
  fn text;
  def text;
  pos int;
BEGIN
  FOREACH fn IN ARRAY ARRAY['public.use_campaign_code(text)',
                            'public.consume_backstory_generation()',
                            'public.consume_portrait_generation()'] LOOP
    IF to_regprocedure(fn) IS NULL THEN CONTINUE; END IF;
    def := pg_get_functiondef(to_regprocedure(fn));
    CONTINUE WHEN position('is_verified_account()' IN def) > 0;
    pos := position(E'\nBEGIN\n' IN def);
    IF pos = 0 THEN
      RAISE EXCEPTION 'Could not find the body of %', fn;
    END IF;
    def := substr(def, 1, pos + 6)
        || E'  IF NOT public.is_verified_account() THEN\n'
        || E'    RAISE EXCEPTION ''Please verify your email first.'' USING ERRCODE = ''42501'';\n'
        || E'  END IF;\n'
        || substr(def, pos + 7);
    EXECUTE def;
  END LOOP;
END $$;
--> statement-breakpoint
CREATE OR REPLACE FUNCTION public.preview_campaign(_code text)
RETURNS TABLE (name text, description text, dm_display_name text, is_own boolean, already_member boolean)
LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public AS $$
  SELECT c.name,
         c.description,
         coalesce(p.display_name, 'Unknown DM'),
         c.dm_user_id = auth.uid(),
         EXISTS (SELECT 1 FROM public.campaign_members m
                 WHERE m.campaign_id = c.id AND m.player_user_id = auth.uid())
  FROM public.campaigns c
  LEFT JOIN public.user_profiles p ON p.user_id = c.dm_user_id
  WHERE auth.uid() IS NOT NULL
    AND public.is_verified_account()
    AND c.join_code = upper(trim(_code))
  LIMIT 1
$$;
--> statement-breakpoint
REVOKE EXECUTE ON FUNCTION public.preview_campaign(text) FROM PUBLIC, anon;
--> statement-breakpoint
GRANT EXECUTE ON FUNCTION public.preview_campaign(text) TO authenticated;
--> statement-breakpoint

-- 4) Trigger functions only run as triggers.
DO $$
DECLARE f record;
BEGIN
  FOR f IN
    SELECT p.oid::regprocedure AS sig
      FROM pg_proc p JOIN pg_namespace n ON n.oid = p.pronamespace
     WHERE n.nspname = 'public' AND p.prorettype = 'trigger'::regtype
  LOOP
    EXECUTE format('REVOKE EXECUTE ON FUNCTION %s FROM PUBLIC, anon, authenticated', f.sig);
  END LOOP;
END $$;
--> statement-breakpoint
DROP POLICY IF EXISTS "Users manage own preferences" ON public.user_preferences;
--> statement-breakpoint
CREATE POLICY "Users manage own preferences" ON public.user_preferences FOR ALL TO authenticated
  USING (auth.uid() = user_id) WITH CHECK (auth.uid() = user_id);
--> statement-breakpoint

-- 5a) Levels: no class above 20 and no total above 20. Lowering is always fine,
--     and so is saving a sheet whose level didn't go up.
CREATE OR REPLACE FUNCTION public.character_level_check()
RETURNS trigger LANGUAGE plpgsql SET search_path = public, pg_temp AS $$
DECLARE
  l1 int := public.class_string_level(coalesce(NEW.class_level, ''));
  l2 int := public.class_string_level(coalesce(NEW.class_level_2, ''));
  before_total int := 0;
BEGIN
  IF TG_OP = 'UPDATE' THEN
    before_total := public.class_string_level(coalesce(OLD.class_level, ''))
                  + public.class_string_level(coalesce(OLD.class_level_2, ''));
    IF l1 + l2 <= before_total
       AND l1 <= greatest(20, public.class_string_level(coalesce(OLD.class_level, '')))
       AND l2 <= greatest(20, public.class_string_level(coalesce(OLD.class_level_2, ''))) THEN
      RETURN NEW;
    END IF;
  END IF;
  IF l1 > 20 OR l2 > 20 THEN
    RAISE EXCEPTION 'A class can''t go above level 20.' USING ERRCODE = '23514';
  END IF;
  IF l1 + l2 > 20 THEN
    RAISE EXCEPTION 'A character''s total level can''t go above 20.' USING ERRCODE = '23514';
  END IF;
  RETURN NEW;
END $$;
--> statement-breakpoint
REVOKE EXECUTE ON FUNCTION public.character_level_check() FROM PUBLIC, anon, authenticated;
--> statement-breakpoint
DROP TRIGGER IF EXISTS trg_character_level_check ON public.characters;
--> statement-breakpoint
CREATE TRIGGER trg_character_level_check BEFORE INSERT OR UPDATE OF class_level, class_level_2
  ON public.characters FOR EACH ROW EXECUTE FUNCTION public.character_level_check();
--> statement-breakpoint

-- 5b) Ability scores always between 1 and 30.
UPDATE public.ability_scores SET
  strength = least(greatest(strength, 1), 30),
  dexterity = least(greatest(dexterity, 1), 30),
  constitution = least(greatest(constitution, 1), 30),
  intelligence = least(greatest(intelligence, 1), 30),
  wisdom = least(greatest(wisdom, 1), 30),
  charisma = least(greatest(charisma, 1), 30)
WHERE greatest(strength, dexterity, constitution, intelligence, wisdom, charisma) > 30
   OR least(strength, dexterity, constitution, intelligence, wisdom, charisma) < 1;
--> statement-breakpoint
ALTER TABLE public.ability_scores DROP CONSTRAINT IF EXISTS ability_scores_range;
--> statement-breakpoint
ALTER TABLE public.ability_scores ADD CONSTRAINT ability_scores_range CHECK (
  strength BETWEEN 1 AND 30 AND dexterity BETWEEN 1 AND 30 AND constitution BETWEEN 1 AND 30
  AND intelligence BETWEEN 1 AND 30 AND wisdom BETWEEN 1 AND 30 AND charisma BETWEEN 1 AND 30);
--> statement-breakpoint

-- 6a) Small settings that used to live on one device (what you've read, timers,
--     trackers). One row per user, area and key.
CREATE TABLE IF NOT EXISTS public.user_state (
  user_id uuid NOT NULL DEFAULT auth.uid() REFERENCES auth.users(id) ON DELETE CASCADE,
  scope text NOT NULL CHECK (scope ~ '^[a-z_]{1,40}$'),
  key text NOT NULL CHECK (char_length(key) BETWEEN 1 AND 200),
  value jsonb NOT NULL,
  updated_at timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (user_id, scope, key),
  CONSTRAINT user_state_size CHECK (pg_column_size(value) <= 65536)
);
--> statement-breakpoint
ALTER TABLE public.user_state ENABLE ROW LEVEL SECURITY;
--> statement-breakpoint
DROP POLICY IF EXISTS "Users manage own state" ON public.user_state;
--> statement-breakpoint
CREATE POLICY "Users manage own state" ON public.user_state FOR ALL TO authenticated
  USING (user_id = auth.uid()) WITH CHECK (user_id = auth.uid());
--> statement-breakpoint
SELECT public.require_verified_account('public.user_state');
--> statement-breakpoint
REVOKE ALL ON public.user_state FROM anon;
--> statement-breakpoint
GRANT SELECT, INSERT, UPDATE, DELETE ON public.user_state TO authenticated;
--> statement-breakpoint
GRANT ALL ON public.user_state TO service_role;
--> statement-breakpoint

-- 6b) Quick-stat rolls: one set of 4d6 x 6 per character, rolled by the database
--     and kept, so reloading or another device can't give a new roll.
CREATE TABLE IF NOT EXISTS public.character_quick_rolls (
  character_id uuid PRIMARY KEY REFERENCES public.characters(id) ON DELETE CASCADE,
  user_id uuid NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  dice jsonb NOT NULL,
  rolled_at timestamptz NOT NULL DEFAULT now()
);
--> statement-breakpoint
ALTER TABLE public.character_quick_rolls ENABLE ROW LEVEL SECURITY;
--> statement-breakpoint
DROP POLICY IF EXISTS "Owner reads quick rolls" ON public.character_quick_rolls;
--> statement-breakpoint
CREATE POLICY "Owner reads quick rolls" ON public.character_quick_rolls FOR SELECT TO authenticated
  USING (user_id = auth.uid());
--> statement-breakpoint
SELECT public.require_verified_account('public.character_quick_rolls');
--> statement-breakpoint
REVOKE ALL ON public.character_quick_rolls FROM anon, authenticated;
--> statement-breakpoint
GRANT SELECT ON public.character_quick_rolls TO authenticated;
--> statement-breakpoint
GRANT ALL ON public.character_quick_rolls TO service_role;
--> statement-breakpoint
-- Returns the character's six rolls as [[d,d,d,d], ...]. The first call rolls them.
-- A sheet made before this update may bring the rolls its device already showed
-- (_from_device), so nobody gets a free re-roll; newer sheets always roll here.
DO $outer$
BEGIN
  EXECUTE format($f$
CREATE OR REPLACE FUNCTION public.quick_stat_rolls(_character_id uuid, _from_device jsonb DEFAULT NULL)
RETURNS jsonb LANGUAGE plpgsql VOLATILE SECURITY DEFINER SET search_path = public, pg_temp AS $body$
DECLARE
  me uuid := auth.uid();
  ch record;
  got jsonb;
  ok boolean := false;
BEGIN
  IF me IS NULL OR NOT public.is_verified_account() THEN
    RAISE EXCEPTION 'Please verify your email first.' USING ERRCODE = '42501';
  END IF;
  SELECT c.id, c.user_id, c.created_at INTO ch FROM public.characters c WHERE c.id = _character_id;
  IF NOT FOUND OR ch.user_id IS DISTINCT FROM me THEN
    RAISE EXCEPTION 'That character isn''t yours.' USING ERRCODE = '42501';
  END IF;
  SELECT q.dice INTO got FROM public.character_quick_rolls q WHERE q.character_id = _character_id;
  IF FOUND THEN RETURN got; END IF;

  IF _from_device IS NOT NULL AND ch.created_at < %L::timestamptz
     AND jsonb_typeof(_from_device) = 'array' AND jsonb_array_length(_from_device) = 6 THEN
    SELECT bool_and(jsonb_typeof(r) = 'array' AND jsonb_array_length(r) = 4
                    AND (SELECT bool_and(jsonb_typeof(d) = 'number'
                                         AND (d #>> '{}') ~ '^[1-6]$')
                           FROM jsonb_array_elements(r) d))
      INTO ok FROM jsonb_array_elements(_from_device) r;
  END IF;

  IF coalesce(ok, false) THEN
    got := _from_device;
  ELSE
    -- The inner query mentions g so it runs again for each of the six rolls.
    SELECT jsonb_agg((SELECT jsonb_agg(1 + floor(random() * 6)::int)
                        FROM generate_series(1, 4) d WHERE g > 0) ORDER BY g)
      INTO got FROM generate_series(1, 6) g;
  END IF;
  INSERT INTO public.character_quick_rolls (character_id, user_id, dice)
  VALUES (_character_id, me, got)
  ON CONFLICT (character_id) DO NOTHING;
  SELECT q.dice INTO got FROM public.character_quick_rolls q WHERE q.character_id = _character_id;
  RETURN got;
END $body$;
$f$, now());
END $outer$;
--> statement-breakpoint
REVOKE EXECUTE ON FUNCTION public.quick_stat_rolls(uuid, jsonb) FROM PUBLIC, anon;
--> statement-breakpoint
GRANT EXECUTE ON FUNCTION public.quick_stat_rolls(uuid, jsonb) TO authenticated;
--> statement-breakpoint

-- 7) Walls for a player's light and darkvision. Only on dim or dark maps, and only
--    walls (drawn walls, closed doors, wall squares) in squares the player can
--    already see, so nothing new about the map is given away. Each wall is
--    [x, y, x2, y2] in squares.
CREATE OR REPLACE FUNCTION public.player_sight_walls(_map_id uuid)
RETURNS jsonb LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path = public, pg_temp AS $$
DECLARE
  m public.battle_maps%ROWTYPE;
  tl bytea;
  out jsonb := '[]'::jsonb;
BEGIN
  IF auth.uid() IS NULL OR NOT public.is_verified_account() THEN RETURN '[]'::jsonb; END IF;
  SELECT * INTO m FROM public.battle_maps WHERE id = _map_id;
  IF NOT FOUND THEN RETURN '[]'::jsonb; END IF;
  IF NOT public.is_campaign_dm(m.campaign_id)
     AND NOT (m.shared AND (public.is_campaign_member(m.campaign_id)
                            OR public.is_campaign_spectator(m.campaign_id))) THEN
    RETURN '[]'::jsonb;
  END IF;
  IF coalesce(m.lighting, 'day') = 'day' THEN RETURN '[]'::jsonb; END IF;

  SELECT coalesce(jsonb_agg(jsonb_build_array(f.x, f.y, f.x2, f.y2)), '[]'::jsonb) INTO out
    FROM public.battle_features f
   WHERE f.map_id = m.id AND f.x2 IS NOT NULL AND f.y2 IS NOT NULL
     AND (f.kind = 'wall' OR (f.kind IN ('door', 'secret_door') AND coalesce(f.state, 'closed') <> 'open'))
     AND (NOT m.fog_enabled OR public.battle_spot_open(m.fog, m.cols, m.rows, f.x, f.y, f.x2, f.y2));

  SELECT t.tiles INTO tl FROM public.battle_map_tiles t WHERE t.map_id = m.id;
  IF tl IS NOT NULL AND octet_length(tl) = m.cols * m.rows THEN
    out := out || coalesce((
      WITH w AS (
        SELECT i % m.cols AS x, i / m.cols AS y
          FROM generate_series(0, m.cols * m.rows - 1) i
         WHERE get_byte(tl, i) = 2
      ), sides AS (
        SELECT w.x, w.y, s.dx, s.dy, s.seg
          FROM w CROSS JOIN (VALUES
            (0, -1, ARRAY[0, 0, 1, 0]), (0, 1, ARRAY[0, 1, 1, 1]),
            (-1, 0, ARRAY[0, 0, 0, 1]), (1, 0, ARRAY[1, 0, 1, 1])) s(dx, dy, seg)
      )
      SELECT jsonb_agg(jsonb_build_array(x + seg[1], y + seg[2], x + seg[3], y + seg[4]))
        FROM sides
       WHERE (x + dx < 0 OR y + dy < 0 OR x + dx >= m.cols OR y + dy >= m.rows
              OR get_byte(tl, (y + dy) * m.cols + (x + dx)) <> 2)
         AND (NOT m.fog_enabled
              OR public.battle_cell_open(m.fog, m.cols, m.rows, x + 0.5, y + 0.5)
              OR public.battle_cell_open(m.fog, m.cols, m.rows, x + dx + 0.5, y + dy + 0.5))
    ), '[]'::jsonb);
  END IF;
  RETURN out;
END $$;
--> statement-breakpoint
REVOKE EXECUTE ON FUNCTION public.player_sight_walls(uuid) FROM PUBLIC, anon;
--> statement-breakpoint
GRANT EXECUTE ON FUNCTION public.player_sight_walls(uuid) TO authenticated;

-- Battle map, round 3: height, auras, conditions on tokens, walls that block
-- sight, a record of moves for replaying a fight, saved moments, and travel
-- maps measured in miles. Needs 0016 and 0017.

-- 1. Tokens: height off the ground, conditions, and an aura that moves with them --------
ALTER TABLE public.battle_tokens ADD COLUMN IF NOT EXISTS elevation_ft integer NOT NULL DEFAULT 0;
ALTER TABLE public.battle_tokens ADD COLUMN IF NOT EXISTS conditions text[] NOT NULL DEFAULT '{}';
ALTER TABLE public.battle_tokens ADD COLUMN IF NOT EXISTS aura_ft smallint NOT NULL DEFAULT 0;
ALTER TABLE public.battle_tokens ADD COLUMN IF NOT EXISTS aura_color text NOT NULL DEFAULT '#7fd1ff';

CREATE OR REPLACE FUNCTION public.battle_conditions_ok(_c text[])
RETURNS boolean LANGUAGE sql IMMUTABLE AS $$
  SELECT cardinality(_c) <= 8 AND COALESCE(bool_and(x = ANY (ARRAY[
    'blinded', 'charmed', 'deafened', 'frightened', 'grappled', 'incapacitated', 'invisible',
    'paralyzed', 'petrified', 'poisoned', 'prone', 'restrained', 'stunned', 'unconscious',
    'exhausted', 'concentrating', 'blessed', 'hasted', 'raging', 'hidden'])), true)
  FROM unnest(_c) AS x
$$;

DO $$ BEGIN
  ALTER TABLE public.battle_tokens ADD CONSTRAINT battle_tokens_elevation_ok CHECK (elevation_ft BETWEEN -1000 AND 10000);
EXCEPTION WHEN duplicate_object THEN NULL; END $$;
DO $$ BEGIN
  ALTER TABLE public.battle_tokens ADD CONSTRAINT battle_tokens_conditions_ok CHECK (public.battle_conditions_ok(conditions));
EXCEPTION WHEN duplicate_object THEN NULL; END $$;
DO $$ BEGIN
  ALTER TABLE public.battle_tokens ADD CONSTRAINT battle_tokens_aura_ok CHECK (aura_ft BETWEEN 0 AND 120 AND aura_color ~ '^#[0-9a-fA-F]{6}$');
EXCEPTION WHEN duplicate_object THEN NULL; END $$;

-- 2. Maps: measured in feet (a battle) or miles (a travel map); the DM's sight helper --
ALTER TABLE public.battle_maps ADD COLUMN IF NOT EXISTS unit text NOT NULL DEFAULT 'ft';
ALTER TABLE public.battle_maps ADD COLUMN IF NOT EXISTS auto_reveal boolean NOT NULL DEFAULT false;
DO $$ BEGIN
  ALTER TABLE public.battle_maps ADD CONSTRAINT battle_maps_unit_ok CHECK (unit IN ('ft', 'mi'));
EXCEPTION WHEN duplicate_object THEN NULL; END $$;

-- 3. Walls: lines that block sight. Only the DM ever reads them. --------------------------
ALTER TABLE public.battle_features DROP CONSTRAINT IF EXISTS battle_features_kind_check;
ALTER TABLE public.battle_features ADD CONSTRAINT battle_features_kind_check
  CHECK (kind IN ('door', 'secret_door', 'trap', 'link', 'wall'));
ALTER TABLE public.battle_features DROP CONSTRAINT IF EXISTS battle_features_shape;
ALTER TABLE public.battle_features ADD CONSTRAINT battle_features_shape
  CHECK ((kind IN ('door', 'secret_door', 'wall')) = (x2 IS NOT NULL AND y2 IS NOT NULL));

CREATE OR REPLACE FUNCTION public.battle_wall_secret()
RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
  IF NEW.kind = 'wall' THEN
    NEW.revealed := false;
    NEW.state := 'closed';
    NEW.label := '';
  END IF;
  RETURN NEW;
END $$;
DROP TRIGGER IF EXISTS trg_battle_features_wall ON public.battle_features;
CREATE TRIGGER trg_battle_features_wall BEFORE INSERT OR UPDATE ON public.battle_features
  FOR EACH ROW EXECUTE FUNCTION public.battle_wall_secret();

-- Walls are secret like unfound traps, so changing them doesn't nudge players' screens.
CREATE OR REPLACE FUNCTION public.battle_feature_rev()
RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE
  o_secret boolean := TG_OP = 'INSERT' OR OLD.kind = 'wall' OR (OLD.kind IN ('secret_door', 'trap') AND NOT OLD.revealed);
  n_secret boolean := TG_OP = 'DELETE' OR NEW.kind = 'wall' OR (NEW.kind IN ('secret_door', 'trap') AND NOT NEW.revealed);
BEGIN
  IF o_secret AND n_secret THEN RETURN NULL; END IF;
  -- A change to the DM's note alone is not news to players.
  IF TG_OP = 'UPDATE' AND (to_jsonb(NEW) - ARRAY['dm_note', 'updated_at']) = (to_jsonb(OLD) - ARRAY['dm_note', 'updated_at']) THEN
    RETURN NULL;
  END IF;
  UPDATE public.battle_maps SET rev = rev + 1
   WHERE id = CASE WHEN TG_OP = 'DELETE' THEN OLD.map_id ELSE NEW.map_id END;
  IF TG_OP = 'UPDATE' AND NEW.map_id <> OLD.map_id THEN
    UPDATE public.battle_maps SET rev = rev + 1 WHERE id = OLD.map_id;
  END IF;
  RETURN NULL;
END $$;

-- 4. Every token move, for replaying a fight (DM only) ------------------------------------
CREATE TABLE IF NOT EXISTS public.battle_moves (
  id bigserial PRIMARY KEY,
  map_id uuid NOT NULL REFERENCES public.battle_maps(id) ON DELETE CASCADE,
  campaign_id uuid NOT NULL REFERENCES public.campaigns(id) ON DELETE CASCADE,
  token_id uuid NOT NULL REFERENCES public.battle_tokens(id) ON DELETE CASCADE,
  x0 real NOT NULL, y0 real NOT NULL, x1 real NOT NULL, y1 real NOT NULL,
  round integer,
  at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS idx_battle_moves_map ON public.battle_moves(map_id, id);
GRANT SELECT, DELETE ON public.battle_moves TO authenticated;
GRANT ALL ON public.battle_moves TO service_role;
REVOKE ALL ON public.battle_moves FROM anon;
REVOKE INSERT, UPDATE ON public.battle_moves FROM authenticated;
GRANT USAGE, SELECT ON SEQUENCE public.battle_moves_id_seq TO service_role;
ALTER TABLE public.battle_moves ENABLE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS "DM reads battle_moves" ON public.battle_moves;
CREATE POLICY "DM reads battle_moves" ON public.battle_moves FOR SELECT TO authenticated
  USING (public.is_campaign_dm(campaign_id));
DROP POLICY IF EXISTS "DM clears battle_moves" ON public.battle_moves;
CREATE POLICY "DM clears battle_moves" ON public.battle_moves FOR DELETE TO authenticated
  USING (public.is_campaign_dm(campaign_id));

CREATE OR REPLACE FUNCTION public.battle_log_move()
RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE r integer; new_id bigint;
BEGIN
  IF NEW.x IS NOT DISTINCT FROM OLD.x AND NEW.y IS NOT DISTINCT FROM OLD.y THEN RETURN NULL; END IF;
  SELECT s.round_number INTO r FROM public.combat_sessions s
   WHERE s.campaign_id = NEW.campaign_id AND s.is_active
   ORDER BY s.updated_at DESC LIMIT 1;
  INSERT INTO public.battle_moves (map_id, campaign_id, token_id, x0, y0, x1, y1, round)
  VALUES (NEW.map_id, NEW.campaign_id, NEW.id, OLD.x, OLD.y, NEW.x, NEW.y, r)
  RETURNING id INTO new_id;
  -- Keep the latest 3000 moves on each map.
  IF new_id % 100 = 0 THEN
    DELETE FROM public.battle_moves WHERE map_id = NEW.map_id AND id < (
      SELECT min(k.id) FROM (SELECT id FROM public.battle_moves WHERE map_id = NEW.map_id
                              ORDER BY id DESC LIMIT 3000) k);
  END IF;
  RETURN NULL;
END $$;
DROP TRIGGER IF EXISTS trg_battle_tokens_log_move ON public.battle_tokens;
CREATE TRIGGER trg_battle_tokens_log_move AFTER UPDATE OF x, y ON public.battle_tokens
  FOR EACH ROW EXECUTE FUNCTION public.battle_log_move();

-- 5. Saved moments: fog, tokens and doors as they were (DM only) ---------------------------
CREATE TABLE IF NOT EXISTS public.battle_snapshots (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  map_id uuid NOT NULL REFERENCES public.battle_maps(id) ON DELETE CASCADE,
  campaign_id uuid NOT NULL REFERENCES public.campaigns(id) ON DELETE CASCADE,
  name text NOT NULL CHECK (char_length(name) BETWEEN 1 AND 80),
  fog bytea NOT NULL DEFAULT '\x'::bytea,
  cols smallint NOT NULL,
  rows smallint NOT NULL,
  tokens jsonb NOT NULL DEFAULT '[]'::jsonb CHECK (jsonb_typeof(tokens) = 'array'),
  features jsonb NOT NULL DEFAULT '[]'::jsonb CHECK (jsonb_typeof(features) = 'array'),
  lighting text NOT NULL DEFAULT 'day',
  weather text NOT NULL DEFAULT 'none',
  created_at timestamptz NOT NULL DEFAULT now(),
  CHECK (octet_length(tokens::text) + octet_length(features::text) <= 400000)
);
CREATE INDEX IF NOT EXISTS idx_battle_snapshots_map ON public.battle_snapshots(map_id, created_at);
GRANT SELECT, INSERT, UPDATE, DELETE ON public.battle_snapshots TO authenticated;
GRANT ALL ON public.battle_snapshots TO service_role;
REVOKE ALL ON public.battle_snapshots FROM anon;
ALTER TABLE public.battle_snapshots ENABLE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS "DM manages battle_snapshots" ON public.battle_snapshots;
CREATE POLICY "DM manages battle_snapshots" ON public.battle_snapshots FOR ALL TO authenticated
  USING (public.is_campaign_dm(campaign_id)) WITH CHECK (public.is_campaign_dm(campaign_id));

CREATE OR REPLACE FUNCTION public.battle_snapshot_fit()
RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE m public.battle_maps%ROWTYPE;
BEGIN
  SELECT * INTO m FROM public.battle_maps WHERE id = NEW.map_id;
  IF NOT FOUND THEN RAISE EXCEPTION 'Battle map not found'; END IF;
  NEW.campaign_id := m.campaign_id;
  IF TG_OP = 'INSERT' AND (SELECT count(*) FROM public.battle_snapshots WHERE map_id = NEW.map_id) >= 50 THEN
    RAISE EXCEPTION 'This map has 50 saved moments. Delete one first.';
  END IF;
  RETURN NEW;
END $$;
DROP TRIGGER IF EXISTS trg_battle_snapshots_fit ON public.battle_snapshots;
CREATE TRIGGER trg_battle_snapshots_fit BEFORE INSERT OR UPDATE ON public.battle_snapshots
  FOR EACH ROW EXECUTE FUNCTION public.battle_snapshot_fit();

-- 6. What a player may see of a shared map (replaces round 2's version) -------------
CREATE OR REPLACE FUNCTION public.player_battle_view(_map_id uuid)
RETURNS jsonb LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path = public AS $$
DECLARE
  m public.battle_maps%ROWTYPE;
  me uuid := auth.uid();
  is_dm boolean;
  active uuid;
BEGIN
  SELECT * INTO m FROM public.battle_maps WHERE id = _map_id;
  IF NOT FOUND THEN RETURN NULL; END IF;
  is_dm := public.is_campaign_dm(m.campaign_id);
  IF NOT is_dm AND NOT (m.shared AND public.is_campaign_member(m.campaign_id)) THEN RETURN NULL; END IF;

  -- The fighter whose turn it is in this campaign's running fight.
  SELECT c.id INTO active
    FROM public.combat_sessions s
    JOIN LATERAL (
      SELECT cc.id FROM public.combat_combatants cc
       WHERE cc.combat_session_id = s.id ORDER BY cc.turn_order
      OFFSET GREATEST(0, LEAST(s.current_turn_index,
        (SELECT count(*) FROM public.combat_combatants x WHERE x.combat_session_id = s.id) - 1))
       LIMIT 1
    ) c ON true
   WHERE s.campaign_id = m.campaign_id AND s.is_active
   ORDER BY s.updated_at DESC LIMIT 1;

  RETURN jsonb_build_object(
    'map', jsonb_build_object(
      'id', m.id, 'campaign_id', m.campaign_id, 'name', m.name,
      'player_image_path', m.player_image_path, 'width_px', m.width_px, 'height_px', m.height_px,
      'cell_px', m.cell_px, 'offset_x', m.offset_x, 'offset_y', m.offset_y, 'cols', m.cols, 'rows', m.rows,
      'feet_per_cell', m.feet_per_cell, 'show_grid', m.show_grid, 'fog_enabled', m.fog_enabled,
      'fog', encode(m.fog, 'hex'), 'players_move', m.players_move, 'rev', m.rev,
      'lighting', m.lighting, 'weather', m.weather, 'unit', m.unit),
    'active_combatant_id', active,
    'tokens', COALESCE((
      WITH seen AS (
        -- Not hidden, and in a revealed square (your own token always shows).
        SELECT t.* FROM public.battle_tokens t
         WHERE t.map_id = m.id AND NOT t.hidden
           AND (t.owner_user_id = me OR NOT m.fog_enabled OR public.battle_cell_open(m.fog, m.cols, m.rows, t.x, t.y))
      ), lit AS (
        -- On a dark map, only what a light or your own token's eyes reach.
        SELECT b.* FROM seen b
         WHERE m.lighting <> 'dark' OR b.owner_user_id = me
            OR EXISTS (SELECT 1 FROM seen s WHERE s.light_ft > 0
                        AND sqrt((s.x - b.x) ^ 2 + (s.y - b.y) ^ 2) * m.feet_per_cell <= s.light_ft)
            OR EXISTS (SELECT 1 FROM seen o WHERE o.owner_user_id = me
                        AND sqrt((o.x - b.x) ^ 2 + (o.y - b.y) ^ 2) * m.feet_per_cell <= GREATEST(o.vision_ft, o.light_ft))
      )
      SELECT jsonb_agg(jsonb_build_object(
        'id', t.id, 'name', CASE WHEN t.name_hidden AND t.owner_user_id IS DISTINCT FROM me THEN '?' ELSE t.name END,
        'kind', t.kind, 'x', t.x, 'y', t.y, 'size', t.size, 'color', t.color, 'icon', t.icon,
        'character_id', t.character_id, 'combatant_id', t.combatant_id,
        'light_ft', t.light_ft, 'vision_ft', CASE WHEN t.owner_user_id = me THEN t.vision_ft ELSE 0 END,
        'elevation_ft', t.elevation_ft, 'conditions', to_jsonb(t.conditions),
        'aura_ft', t.aura_ft, 'aura_color', t.aura_color,
        'mine', t.owner_user_id = me) ORDER BY t.created_at)
      FROM lit t
    ), '[]'::jsonb),
    'pins', COALESCE((
      SELECT jsonb_agg(jsonb_build_object(
        'id', p.id, 'x', p.x, 'y', p.y, 'title', p.title, 'note', p.note, 'icon', p.icon,
        'lore_page_id', CASE WHEN l.is_visible_to_players THEN p.lore_page_id END,
        'lore_title', CASE WHEN l.is_visible_to_players THEN l.title END) ORDER BY p.created_at)
      FROM public.battle_pins p
      LEFT JOIN public.lore_pages l ON l.id = p.lore_page_id
      WHERE p.map_id = m.id AND NOT p.dm_only
        AND (NOT m.fog_enabled OR public.battle_cell_open(m.fog, m.cols, m.rows, p.x, p.y))
    ), '[]'::jsonb),
    'marks', COALESCE((
      SELECT jsonb_agg(jsonb_build_object(
        'id', k.id, 'kind', k.kind, 'points', k.points, 'color', k.color, 'width', k.width,
        'label', k.label, 'mine', k.author_id = me) ORDER BY k.created_at)
      FROM public.battle_marks k
      WHERE k.map_id = m.id AND NOT k.dm_only
        AND (k.author_id = me OR NOT m.fog_enabled OR EXISTS (
          SELECT 1 FROM jsonb_array_elements(k.points) p
           WHERE public.battle_cell_open(m.fog, m.cols, m.rows, (p->>0)::float8, (p->>1)::float8)))
    ), '[]'::jsonb),
    -- Doors, found secret doors and traps, and stairs. No DM notes, no target map.
    'features', COALESCE((
      SELECT jsonb_agg(jsonb_build_object(
        'id', f.id, 'kind', CASE WHEN f.kind = 'secret_door' THEN 'door' ELSE f.kind END,
        'x', f.x, 'y', f.y, 'x2', f.x2, 'y2', f.y2,
        'state', CASE WHEN f.kind IN ('door', 'secret_door') THEN f.state END,
        'label', f.label) ORDER BY f.created_at)
      FROM public.battle_features f
      WHERE f.map_id = m.id AND f.kind <> 'wall'
        AND (f.kind IN ('door', 'link') OR f.revealed)
        AND (NOT m.fog_enabled OR public.battle_spot_open(m.fog, m.cols, m.rows, f.x, f.y, f.x2, f.y2))
    ), '[]'::jsonb)
  );
END $$;

-- 7. Who may call what ----------------------------------------------------------------
REVOKE EXECUTE ON FUNCTION public.battle_log_move() FROM PUBLIC, anon, authenticated;
REVOKE EXECUTE ON FUNCTION public.battle_snapshot_fit() FROM PUBLIC, anon, authenticated;
REVOKE EXECUTE ON FUNCTION public.battle_feature_rev() FROM PUBLIC, anon, authenticated;
REVOKE EXECUTE ON FUNCTION public.player_battle_view(uuid) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.player_battle_view(uuid) TO authenticated;

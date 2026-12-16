-- Battle map, round 2: light and darkness, doors and traps, stairs to other
-- maps, maps built square by square, pings, and weather. Needs 0016.
--
-- Same rules as round 1:
-- * Players never read these tables. What they may see comes from
--   player_battle_view(): secret doors and traps only once the DM reveals them,
--   nothing under fog, and on a dark map only the tokens that a light or their
--   own eyes reach. The DM's notes on doors and traps never leave the server.
-- * A built map's squares are DM-only; players get the fogged picture.
-- Safe to run twice.

-- 1. Light, darkness and weather -------------------------------------------------------
ALTER TABLE public.battle_maps ADD COLUMN IF NOT EXISTS lighting text NOT NULL DEFAULT 'day';
ALTER TABLE public.battle_maps ADD COLUMN IF NOT EXISTS weather text NOT NULL DEFAULT 'none';
DO $$ BEGIN
  ALTER TABLE public.battle_maps ADD CONSTRAINT battle_maps_lighting_ok CHECK (lighting IN ('day', 'dim', 'dark'));
EXCEPTION WHEN duplicate_object THEN NULL; END $$;
DO $$ BEGIN
  ALTER TABLE public.battle_maps ADD CONSTRAINT battle_maps_weather_ok CHECK (weather IN ('none', 'rain', 'storm', 'snow', 'fog', 'ash', 'leaves'));
EXCEPTION WHEN duplicate_object THEN NULL; END $$;

-- How far a token's light reaches, and how far it sees in the dark, in feet.
ALTER TABLE public.battle_tokens ADD COLUMN IF NOT EXISTS light_ft smallint NOT NULL DEFAULT 0;
ALTER TABLE public.battle_tokens ADD COLUMN IF NOT EXISTS vision_ft smallint NOT NULL DEFAULT 0;
DO $$ BEGIN
  ALTER TABLE public.battle_tokens ADD CONSTRAINT battle_tokens_light_ok CHECK (light_ft BETWEEN 0 AND 120);
EXCEPTION WHEN duplicate_object THEN NULL; END $$;
DO $$ BEGIN
  ALTER TABLE public.battle_tokens ADD CONSTRAINT battle_tokens_vision_ok CHECK (vision_ft BETWEEN 0 AND 300);
EXCEPTION WHEN duplicate_object THEN NULL; END $$;

-- 2. Doors, secret doors, traps, and stairs or portals to another map ------------------
-- A door is the edge between squares, from (x, y) to (x2, y2). A trap or a
-- link sits at (x, y). Secret doors and traps stay hidden from players until
-- revealed. dm_note is for the DM only.
CREATE TABLE IF NOT EXISTS public.battle_features (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  map_id uuid NOT NULL REFERENCES public.battle_maps(id) ON DELETE CASCADE,
  campaign_id uuid NOT NULL REFERENCES public.campaigns(id) ON DELETE CASCADE,
  kind text NOT NULL CHECK (kind IN ('door', 'secret_door', 'trap', 'link')),
  x real NOT NULL CHECK (x >= 0 AND x <= 200),
  y real NOT NULL CHECK (y >= 0 AND y <= 200),
  x2 real CHECK (x2 IS NULL OR (x2 >= 0 AND x2 <= 200)),
  y2 real CHECK (y2 IS NULL OR (y2 >= 0 AND y2 <= 200)),
  state text NOT NULL DEFAULT 'closed' CHECK (state IN ('open', 'closed', 'locked')),
  revealed boolean NOT NULL DEFAULT false,
  label text NOT NULL DEFAULT '' CHECK (char_length(label) <= 60),
  target_map_id uuid REFERENCES public.battle_maps(id) ON DELETE SET NULL,
  dm_note text NOT NULL DEFAULT '' CHECK (char_length(dm_note) <= 500),
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT battle_features_shape CHECK ((kind IN ('door', 'secret_door')) = (x2 IS NOT NULL AND y2 IS NOT NULL)),
  CONSTRAINT battle_features_link CHECK (target_map_id IS NULL OR kind = 'link')
);
CREATE INDEX IF NOT EXISTS idx_battle_features_map ON public.battle_features(map_id);

CREATE OR REPLACE FUNCTION public.battle_feature_fit()
RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE m public.battle_maps%ROWTYPE;
BEGIN
  SELECT * INTO m FROM public.battle_maps WHERE id = NEW.map_id;
  IF NOT FOUND THEN RAISE EXCEPTION 'Battle map not found'; END IF;
  NEW.campaign_id := m.campaign_id;
  IF NEW.x > m.cols OR NEW.y > m.rows OR COALESCE(NEW.x2, 0) > m.cols OR COALESCE(NEW.y2, 0) > m.rows THEN
    RAISE EXCEPTION 'That spot is off the map';
  END IF;
  IF NEW.target_map_id IS NOT NULL AND (NEW.target_map_id = NEW.map_id OR NOT EXISTS (
    SELECT 1 FROM public.battle_maps t WHERE t.id = NEW.target_map_id AND t.campaign_id = m.campaign_id
  )) THEN RAISE EXCEPTION 'That map is not in this campaign'; END IF;
  RETURN NEW;
END $$;

-- Tell players' screens to refresh, unless the change stays secret.
CREATE OR REPLACE FUNCTION public.battle_feature_rev()
RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE
  o_secret boolean := TG_OP = 'INSERT' OR (OLD.kind IN ('secret_door', 'trap') AND NOT OLD.revealed);
  n_secret boolean := TG_OP = 'DELETE' OR (NEW.kind IN ('secret_door', 'trap') AND NOT NEW.revealed);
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

GRANT SELECT, INSERT, UPDATE, DELETE ON public.battle_features TO authenticated;
GRANT ALL ON public.battle_features TO service_role;
REVOKE ALL ON public.battle_features FROM anon;
ALTER TABLE public.battle_features ENABLE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS "DM manages battle_features" ON public.battle_features;
CREATE POLICY "DM manages battle_features" ON public.battle_features FOR ALL TO authenticated
  USING (public.is_campaign_dm(campaign_id)) WITH CHECK (public.is_campaign_dm(campaign_id));
DROP TRIGGER IF EXISTS trg_battle_features_fit ON public.battle_features;
CREATE TRIGGER trg_battle_features_fit BEFORE INSERT OR UPDATE ON public.battle_features
  FOR EACH ROW EXECUTE FUNCTION public.battle_feature_fit();
DROP TRIGGER IF EXISTS trg_battle_features_rev ON public.battle_features;
CREATE TRIGGER trg_battle_features_rev AFTER INSERT OR UPDATE OR DELETE ON public.battle_features
  FOR EACH ROW EXECUTE FUNCTION public.battle_feature_rev();
DROP TRIGGER IF EXISTS trg_battle_features_updated_at ON public.battle_features;
CREATE TRIGGER trg_battle_features_updated_at BEFORE UPDATE ON public.battle_features
  FOR EACH ROW EXECUTE FUNCTION public.set_updated_at();

-- 3. Maps built square by square (DM only) ------------------------------------------
-- One byte per square, row by row: which kind of ground it is. Players never
-- read this; they get the picture made from it, with the fog painted on.
CREATE TABLE IF NOT EXISTS public.battle_map_tiles (
  map_id uuid PRIMARY KEY REFERENCES public.battle_maps(id) ON DELETE CASCADE,
  campaign_id uuid NOT NULL REFERENCES public.campaigns(id) ON DELETE CASCADE,
  tiles bytea NOT NULL DEFAULT '\x'::bytea,
  updated_at timestamptz NOT NULL DEFAULT now()
);

CREATE OR REPLACE FUNCTION public.battle_tiles_fit()
RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE m public.battle_maps%ROWTYPE;
BEGIN
  SELECT * INTO m FROM public.battle_maps WHERE id = NEW.map_id;
  IF NOT FOUND THEN RAISE EXCEPTION 'Battle map not found'; END IF;
  NEW.campaign_id := m.campaign_id;
  IF octet_length(NEW.tiles) NOT IN (0, m.cols::int * m.rows::int) THEN
    RAISE EXCEPTION 'The squares don''t match the map size';
  END IF;
  RETURN NEW;
END $$;

GRANT SELECT, INSERT, UPDATE, DELETE ON public.battle_map_tiles TO authenticated;
GRANT ALL ON public.battle_map_tiles TO service_role;
REVOKE ALL ON public.battle_map_tiles FROM anon;
ALTER TABLE public.battle_map_tiles ENABLE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS "DM manages battle_map_tiles" ON public.battle_map_tiles;
CREATE POLICY "DM manages battle_map_tiles" ON public.battle_map_tiles FOR ALL TO authenticated
  USING (public.is_campaign_dm(campaign_id)) WITH CHECK (public.is_campaign_dm(campaign_id));
DROP TRIGGER IF EXISTS trg_battle_map_tiles_fit ON public.battle_map_tiles;
CREATE TRIGGER trg_battle_map_tiles_fit BEFORE INSERT OR UPDATE ON public.battle_map_tiles
  FOR EACH ROW EXECUTE FUNCTION public.battle_tiles_fit();
DROP TRIGGER IF EXISTS trg_battle_map_tiles_updated_at ON public.battle_map_tiles;
CREATE TRIGGER trg_battle_map_tiles_updated_at BEFORE UPDATE ON public.battle_map_tiles
  FOR EACH ROW EXECUTE FUNCTION public.set_updated_at();

-- 4. Pings: "look here!" for a few seconds -------------------------------------------
CREATE TABLE IF NOT EXISTS public.battle_pings (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  map_id uuid NOT NULL REFERENCES public.battle_maps(id) ON DELETE CASCADE,
  campaign_id uuid NOT NULL REFERENCES public.campaigns(id) ON DELETE CASCADE,
  author_id uuid NOT NULL,
  x real NOT NULL CHECK (x >= 0 AND x <= 200),
  y real NOT NULL CHECK (y >= 0 AND y <= 200),
  color text NOT NULL DEFAULT '#ffd27a' CHECK (color ~ '^#[0-9a-fA-F]{6}$'),
  created_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS idx_battle_pings_map ON public.battle_pings(map_id, created_at);
GRANT SELECT ON public.battle_pings TO authenticated;
GRANT ALL ON public.battle_pings TO service_role;
REVOKE ALL ON public.battle_pings FROM anon;
REVOKE INSERT, UPDATE, DELETE ON public.battle_pings FROM authenticated;
ALTER TABLE public.battle_pings ENABLE ROW LEVEL SECURITY;
-- The DM sees every ping; players see pings on the map they are being shown.
DROP POLICY IF EXISTS "See pings on the shown map" ON public.battle_pings;
CREATE POLICY "See pings on the shown map" ON public.battle_pings FOR SELECT TO authenticated
  USING (
    public.is_campaign_dm(campaign_id)
    OR (public.is_campaign_member(campaign_id)
        AND EXISTS (SELECT 1 FROM public.battle_maps m WHERE m.id = battle_pings.map_id AND m.shared))
  );

CREATE OR REPLACE FUNCTION public.ping_battle_map(_map_id uuid, _x double precision, _y double precision, _color text)
RETURNS void LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE m public.battle_maps%ROWTYPE;
BEGIN
  SELECT * INTO m FROM public.battle_maps WHERE id = _map_id;
  IF NOT FOUND OR NOT (public.is_campaign_dm(m.campaign_id) OR (m.shared AND public.is_campaign_member(m.campaign_id))) THEN
    RAISE EXCEPTION 'You can only ping the map your DM is showing';
  END IF;
  IF _x IS NULL OR _y IS NULL OR _x < 0 OR _y < 0 OR _x > m.cols OR _y > m.rows THEN
    RAISE EXCEPTION 'That spot is off the map';
  END IF;
  -- One ping a second each is plenty.
  IF EXISTS (SELECT 1 FROM public.battle_pings WHERE map_id = _map_id AND author_id = auth.uid() AND created_at > now() - interval '1 second') THEN
    RETURN;
  END IF;
  DELETE FROM public.battle_pings WHERE map_id = _map_id AND created_at < now() - interval '2 minutes';
  INSERT INTO public.battle_pings (map_id, campaign_id, author_id, x, y, color)
  VALUES (_map_id, m.campaign_id, auth.uid(), _x, _y,
          CASE WHEN _color ~ '^#[0-9a-fA-F]{6}$' THEN _color ELSE '#ffd27a' END);
END $$;

-- 5. Opening and closing doors --------------------------------------------------------
-- Is a door edge (or a single spot) next to a square the players can see?
CREATE OR REPLACE FUNCTION public.battle_spot_open(_fog bytea, _cols integer, _rows integer,
  _x double precision, _y double precision, _x2 double precision, _y2 double precision)
RETURNS boolean LANGUAGE sql IMMUTABLE AS $$
  SELECT CASE
    WHEN _x2 IS NULL OR _y2 IS NULL THEN public.battle_cell_open(_fog, _cols, _rows, _x, _y)
    ELSE EXISTS (
      SELECT 1 FROM (VALUES (-0.25, -0.25), (0.25, -0.25), (-0.25, 0.25), (0.25, 0.25)) d(dx, dy)
       WHERE public.battle_cell_open(_fog, _cols, _rows, (_x + _x2) / 2 + d.dx, (_y + _y2) / 2 + d.dy)
    )
  END
$$;

-- The DM opens, closes or unlocks any door. A player opens or closes a door
-- they can see on the shown map, unless it's locked.
CREATE OR REPLACE FUNCTION public.toggle_battle_door(_feature_id uuid)
RETURNS text LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE f public.battle_features%ROWTYPE; m public.battle_maps%ROWTYPE; next_state text;
BEGIN
  SELECT * INTO f FROM public.battle_features WHERE id = _feature_id;
  IF NOT FOUND OR f.kind NOT IN ('door', 'secret_door') THEN RAISE EXCEPTION 'Door not found'; END IF;
  SELECT * INTO m FROM public.battle_maps WHERE id = f.map_id;
  IF NOT public.is_campaign_dm(m.campaign_id) THEN
    IF NOT (m.shared AND public.is_campaign_member(m.campaign_id))
       OR (f.kind = 'secret_door' AND NOT f.revealed)
       OR (m.fog_enabled AND NOT public.battle_spot_open(m.fog, m.cols, m.rows, f.x, f.y, f.x2, f.y2)) THEN
      RAISE EXCEPTION 'Door not found';
    END IF;
    IF f.state = 'locked' THEN RAISE EXCEPTION 'That door is locked'; END IF;
  END IF;
  next_state := CASE WHEN f.state = 'open' THEN 'closed' ELSE 'open' END;
  UPDATE public.battle_features SET state = next_state WHERE id = _feature_id;
  RETURN next_state;
END $$;

-- 6. What a player may see of a shared map (replaces round 1's version) -------------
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
      'lighting', m.lighting, 'weather', m.weather),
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
      WHERE f.map_id = m.id
        AND (f.kind IN ('door', 'link') OR f.revealed)
        AND (NOT m.fog_enabled OR public.battle_spot_open(m.fog, m.cols, m.rows, f.x, f.y, f.x2, f.y2))
    ), '[]'::jsonb)
  );
END $$;

-- 7. Who may call what ----------------------------------------------------------------
REVOKE EXECUTE ON FUNCTION public.battle_feature_fit() FROM PUBLIC, anon, authenticated;
REVOKE EXECUTE ON FUNCTION public.battle_feature_rev() FROM PUBLIC, anon, authenticated;
REVOKE EXECUTE ON FUNCTION public.battle_tiles_fit() FROM PUBLIC, anon, authenticated;
REVOKE EXECUTE ON FUNCTION public.ping_battle_map(uuid, double precision, double precision, text) FROM PUBLIC, anon;
REVOKE EXECUTE ON FUNCTION public.toggle_battle_door(uuid) FROM PUBLIC, anon;
REVOKE EXECUTE ON FUNCTION public.player_battle_view(uuid) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.ping_battle_map(uuid, double precision, double precision, text) TO authenticated;
GRANT EXECUTE ON FUNCTION public.toggle_battle_door(uuid) TO authenticated;
GRANT EXECUTE ON FUNCTION public.player_battle_view(uuid) TO authenticated;

-- 8. Live updates ----------------------------------------------------------------------
DO $$ BEGIN ALTER PUBLICATION supabase_realtime ADD TABLE public.battle_features; EXCEPTION WHEN duplicate_object OR undefined_object THEN NULL; END $$;
DO $$ BEGIN ALTER PUBLICATION supabase_realtime ADD TABLE public.battle_pings; EXCEPTION WHEN duplicate_object OR undefined_object THEN NULL; END $$;

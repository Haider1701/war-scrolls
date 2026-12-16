-- Battle maps (Dec 2026): a grid map for fights and dungeons, with fog of war,
-- tokens that move live, pins linked to Lore pages, drawings and spell areas.
--
-- Privacy rules:
-- * Players never read the battle map tables directly. They get one filtered
--   picture of the shared map from player_battle_view(), so hidden tokens,
--   DM-only pins and drawings, and anything under fog never leave the server.
-- * The map picture players load is a copy made by the DM's browser with the
--   fog already painted black (player_image_path). The original picture stays
--   DM-only in storage.
-- * Players change things only through small functions that check every value.
-- Safe to run twice.

-- 1. Private picture storage ------------------------------------------------------
INSERT INTO storage.buckets (id, name, public) VALUES ('battle-maps', 'battle-maps', false)
  ON CONFLICT (id) DO NOTHING;
UPDATE storage.buckets SET public = false WHERE id = 'battle-maps';

-- 2. Maps -------------------------------------------------------------------------
-- Positions are in grid cells: x = 2.5 is the middle of the third column.
-- fog is one bit per cell (row by row, bit set = the players can see that cell).
CREATE TABLE IF NOT EXISTS public.battle_maps (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  campaign_id uuid NOT NULL REFERENCES public.campaigns(id) ON DELETE CASCADE,
  name text NOT NULL CHECK (char_length(btrim(name)) BETWEEN 1 AND 80),
  image_path text CHECK (image_path IS NULL OR char_length(image_path) <= 300),
  player_image_path text CHECK (player_image_path IS NULL OR char_length(player_image_path) <= 300),
  width_px integer NOT NULL CHECK (width_px BETWEEN 1 AND 12000),
  height_px integer NOT NULL CHECK (height_px BETWEEN 1 AND 12000),
  cell_px real NOT NULL CHECK (cell_px BETWEEN 8 AND 2000),
  offset_x real NOT NULL DEFAULT 0 CHECK (offset_x >= 0 AND offset_x < cell_px),
  offset_y real NOT NULL DEFAULT 0 CHECK (offset_y >= 0 AND offset_y < cell_px),
  cols smallint NOT NULL CHECK (cols BETWEEN 1 AND 200),
  rows smallint NOT NULL CHECK (rows BETWEEN 1 AND 200),
  feet_per_cell real NOT NULL DEFAULT 5 CHECK (feet_per_cell > 0 AND feet_per_cell <= 5280),
  show_grid boolean NOT NULL DEFAULT true,
  fog_enabled boolean NOT NULL DEFAULT true,
  fog bytea NOT NULL DEFAULT '\x'::bytea,
  shared boolean NOT NULL DEFAULT false,
  players_move boolean NOT NULL DEFAULT true,
  rev bigint NOT NULL DEFAULT 0,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT battle_maps_fog_size CHECK (octet_length(fog) IN (0, (cols::int * rows::int + 7) / 8))
);
CREATE INDEX IF NOT EXISTS idx_battle_maps_campaign ON public.battle_maps(campaign_id, created_at);
-- Players see one battle map at a time.
CREATE UNIQUE INDEX IF NOT EXISTS battle_maps_one_shared ON public.battle_maps(campaign_id) WHERE shared;
GRANT SELECT, INSERT, UPDATE, DELETE ON public.battle_maps TO authenticated;
GRANT ALL ON public.battle_maps TO service_role;
REVOKE ALL ON public.battle_maps FROM anon;
ALTER TABLE public.battle_maps ENABLE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS "DM manages battle maps" ON public.battle_maps;
CREATE POLICY "DM manages battle maps" ON public.battle_maps FOR ALL TO authenticated
  USING (public.is_campaign_dm(campaign_id)) WITH CHECK (public.is_campaign_dm(campaign_id));
-- Players can see that a shared map exists and when it changes (rev); the
-- contents come from player_battle_view().
DROP POLICY IF EXISTS "Members see the shared battle map" ON public.battle_maps;
CREATE POLICY "Members see the shared battle map" ON public.battle_maps FOR SELECT TO authenticated
  USING (shared AND public.is_campaign_member(campaign_id));
DROP TRIGGER IF EXISTS trg_battle_maps_updated_at ON public.battle_maps;
CREATE TRIGGER trg_battle_maps_updated_at BEFORE UPDATE ON public.battle_maps
  FOR EACH ROW EXECUTE FUNCTION public.set_updated_at();

-- 3. Tokens -----------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS public.battle_tokens (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  map_id uuid NOT NULL REFERENCES public.battle_maps(id) ON DELETE CASCADE,
  campaign_id uuid NOT NULL REFERENCES public.campaigns(id) ON DELETE CASCADE,
  name text NOT NULL CHECK (char_length(btrim(name)) BETWEEN 1 AND 60),
  kind text NOT NULL DEFAULT 'monster' CHECK (kind IN ('pc', 'npc', 'monster', 'object')),
  x real NOT NULL CHECK (x >= 0 AND x <= 200),
  y real NOT NULL CHECK (y >= 0 AND y <= 200),
  size real NOT NULL DEFAULT 1 CHECK (size BETWEEN 0.5 AND 6),
  color text NOT NULL DEFAULT '#c43030' CHECK (color ~ '^#[0-9a-fA-F]{6}$'),
  icon text NOT NULL DEFAULT '' CHECK (char_length(icon) <= 8),
  character_id uuid REFERENCES public.characters(id) ON DELETE SET NULL,
  combatant_id uuid REFERENCES public.combat_combatants(id) ON DELETE SET NULL,
  owner_user_id uuid,
  hidden boolean NOT NULL DEFAULT false,
  name_hidden boolean NOT NULL DEFAULT false,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS idx_battle_tokens_map ON public.battle_tokens(map_id);

-- 4. Pins and notes -------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS public.battle_pins (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  map_id uuid NOT NULL REFERENCES public.battle_maps(id) ON DELETE CASCADE,
  campaign_id uuid NOT NULL REFERENCES public.campaigns(id) ON DELETE CASCADE,
  x real NOT NULL CHECK (x >= 0 AND x <= 200),
  y real NOT NULL CHECK (y >= 0 AND y <= 200),
  title text NOT NULL CHECK (char_length(btrim(title)) BETWEEN 1 AND 80),
  note text NOT NULL DEFAULT '' CHECK (char_length(note) <= 2000),
  icon text NOT NULL DEFAULT '📍' CHECK (char_length(icon) BETWEEN 1 AND 8),
  lore_page_id uuid REFERENCES public.lore_pages(id) ON DELETE SET NULL,
  dm_only boolean NOT NULL DEFAULT false,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS idx_battle_pins_map ON public.battle_pins(map_id);

-- 5. Drawings and spell areas ---------------------------------------------------------
-- points: [[x, y], ...] in cells. free/line = the path; circle = [centre, edge];
-- cone/ray = [origin, tip]; square = [corner, opposite corner].
CREATE TABLE IF NOT EXISTS public.battle_marks (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  map_id uuid NOT NULL REFERENCES public.battle_maps(id) ON DELETE CASCADE,
  campaign_id uuid NOT NULL REFERENCES public.campaigns(id) ON DELETE CASCADE,
  author_id uuid NOT NULL DEFAULT auth.uid(),
  kind text NOT NULL CHECK (kind IN ('free', 'line', 'circle', 'cone', 'square', 'ray')),
  points jsonb NOT NULL CHECK (jsonb_typeof(points) = 'array' AND jsonb_array_length(points) BETWEEN 1 AND 400),
  color text NOT NULL DEFAULT '#ff6a00' CHECK (color ~ '^#[0-9a-fA-F]{6}$'),
  width real NOT NULL DEFAULT 0.12 CHECK (width > 0 AND width <= 2),
  label text NOT NULL DEFAULT '' CHECK (char_length(label) <= 60),
  dm_only boolean NOT NULL DEFAULT false,
  created_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS idx_battle_marks_map ON public.battle_marks(map_id);

-- Every point is a pair of numbers on the map.
CREATE OR REPLACE FUNCTION public.battle_points_ok(_points jsonb, _cols integer, _rows integer)
RETURNS boolean LANGUAGE sql IMMUTABLE AS $$
  SELECT jsonb_typeof(_points) = 'array'
    AND jsonb_array_length(_points) BETWEEN 1 AND 400
    AND NOT EXISTS (
      SELECT 1 FROM jsonb_array_elements(_points) p
      WHERE jsonb_typeof(p) <> 'array' OR jsonb_array_length(p) <> 2
         OR jsonb_typeof(p->0) <> 'number' OR jsonb_typeof(p->1) <> 'number'
         OR (p->>0)::numeric < 0 OR (p->>1)::numeric < 0
         OR (p->>0)::numeric > _cols OR (p->>1)::numeric > _rows
    )
$$;

-- 6. Keep every row tied to its map's campaign, and check links ---------------------
CREATE OR REPLACE FUNCTION public.battle_child_fit()
RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE m public.battle_maps%ROWTYPE;
BEGIN
  SELECT * INTO m FROM public.battle_maps WHERE id = NEW.map_id;
  IF NOT FOUND THEN RAISE EXCEPTION 'Battle map not found'; END IF;
  NEW.campaign_id := m.campaign_id;
  IF NEW.x > m.cols OR NEW.y > m.rows THEN RAISE EXCEPTION 'That spot is off the map'; END IF;
  IF TG_TABLE_NAME = 'battle_tokens' THEN
    IF NEW.combatant_id IS NOT NULL AND NOT EXISTS (
      SELECT 1 FROM public.combat_combatants c WHERE c.id = NEW.combatant_id AND c.campaign_id = m.campaign_id
    ) THEN RAISE EXCEPTION 'That fighter is not in this campaign'; END IF;
    IF NEW.owner_user_id IS NOT NULL AND NOT EXISTS (
      SELECT 1 FROM public.campaign_members cm WHERE cm.campaign_id = m.campaign_id AND cm.player_user_id = NEW.owner_user_id
    ) THEN RAISE EXCEPTION 'That player is not in this campaign'; END IF;
    IF NEW.character_id IS NOT NULL AND NOT EXISTS (
      SELECT 1 FROM public.campaign_members cm WHERE cm.campaign_id = m.campaign_id AND cm.character_id = NEW.character_id
    ) THEN RAISE EXCEPTION 'That character is not in this campaign'; END IF;
  ELSIF TG_TABLE_NAME = 'battle_pins' THEN
    IF NEW.lore_page_id IS NOT NULL AND NOT EXISTS (
      SELECT 1 FROM public.lore_pages l WHERE l.id = NEW.lore_page_id AND l.campaign_id = m.campaign_id
    ) THEN RAISE EXCEPTION 'That lore page is not in this campaign'; END IF;
  END IF;
  RETURN NEW;
END $$;

CREATE OR REPLACE FUNCTION public.battle_mark_fit()
RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE m public.battle_maps%ROWTYPE;
BEGIN
  SELECT * INTO m FROM public.battle_maps WHERE id = NEW.map_id;
  IF NOT FOUND THEN RAISE EXCEPTION 'Battle map not found'; END IF;
  NEW.campaign_id := m.campaign_id;
  IF NOT public.battle_points_ok(NEW.points, m.cols, m.rows) THEN RAISE EXCEPTION 'Drawing points are off the map'; END IF;
  RETURN NEW;
END $$;

-- Tell players' screens that the shared map changed. Changes only the DM can
-- see (hidden tokens, DM-only pins and drawings) don't count.
CREATE OR REPLACE FUNCTION public.battle_bump_rev()
RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE
  o jsonb := CASE WHEN TG_OP = 'INSERT' THEN NULL ELSE to_jsonb(OLD) END;
  n jsonb := CASE WHEN TG_OP = 'DELETE' THEN NULL ELSE to_jsonb(NEW) END;
  secret text := CASE TG_TABLE_NAME WHEN 'battle_tokens' THEN 'hidden' ELSE 'dm_only' END;
BEGIN
  IF COALESCE((o->>secret)::boolean, true) AND COALESCE((n->>secret)::boolean, true) THEN RETURN NULL; END IF;
  UPDATE public.battle_maps SET rev = rev + 1 WHERE id = COALESCE((n->>'map_id')::uuid, (o->>'map_id')::uuid);
  RETURN NULL;
END $$;

DO $$
DECLARE t text;
BEGIN
  FOREACH t IN ARRAY ARRAY['battle_tokens', 'battle_pins', 'battle_marks'] LOOP
    EXECUTE format('GRANT SELECT, INSERT, UPDATE, DELETE ON public.%I TO authenticated', t);
    EXECUTE format('GRANT ALL ON public.%I TO service_role', t);
    EXECUTE format('REVOKE ALL ON public.%I FROM anon', t);
    EXECUTE format('ALTER TABLE public.%I ENABLE ROW LEVEL SECURITY', t);
    EXECUTE format('DROP POLICY IF EXISTS "DM manages %s" ON public.%I', t, t);
    EXECUTE format('CREATE POLICY "DM manages %s" ON public.%I FOR ALL TO authenticated USING (public.is_campaign_dm(campaign_id)) WITH CHECK (public.is_campaign_dm(campaign_id))', t, t);
    EXECUTE format('DROP TRIGGER IF EXISTS trg_%s_fit ON public.%I', t, t);
    EXECUTE format('CREATE TRIGGER trg_%s_fit BEFORE INSERT OR UPDATE ON public.%I FOR EACH ROW EXECUTE FUNCTION public.%I()', t, t,
      CASE WHEN t = 'battle_marks' THEN 'battle_mark_fit' ELSE 'battle_child_fit' END);
    EXECUTE format('DROP TRIGGER IF EXISTS trg_%s_rev ON public.%I', t, t);
    EXECUTE format('CREATE TRIGGER trg_%s_rev AFTER INSERT OR UPDATE OR DELETE ON public.%I FOR EACH ROW EXECUTE FUNCTION public.battle_bump_rev()', t, t);
  END LOOP;
END $$;
DROP TRIGGER IF EXISTS trg_battle_tokens_updated_at ON public.battle_tokens;
CREATE TRIGGER trg_battle_tokens_updated_at BEFORE UPDATE ON public.battle_tokens FOR EACH ROW EXECUTE FUNCTION public.set_updated_at();
DROP TRIGGER IF EXISTS trg_battle_pins_updated_at ON public.battle_pins;
CREATE TRIGGER trg_battle_pins_updated_at BEFORE UPDATE ON public.battle_pins FOR EACH ROW EXECUTE FUNCTION public.set_updated_at();

-- A map can't move to another campaign (its tokens and pictures belong to this one).
CREATE OR REPLACE FUNCTION public.battle_map_guard()
RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
  IF NEW.campaign_id <> OLD.campaign_id THEN RAISE EXCEPTION 'A battle map stays in its campaign'; END IF;
  RETURN NEW;
END $$;
DROP TRIGGER IF EXISTS trg_battle_maps_guard ON public.battle_maps;
CREATE TRIGGER trg_battle_maps_guard BEFORE UPDATE ON public.battle_maps FOR EACH ROW EXECUTE FUNCTION public.battle_map_guard();

-- A change to the map itself (fog, grid, settings, the players' picture) also
-- tells players' screens to refresh. The original picture's path doesn't count.
CREATE OR REPLACE FUNCTION public.battle_map_rev()
RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
  IF (to_jsonb(NEW) - ARRAY['rev', 'updated_at', 'image_path']) IS DISTINCT FROM (to_jsonb(OLD) - ARRAY['rev', 'updated_at', 'image_path']) THEN
    NEW.rev := OLD.rev + 1;
  END IF;
  RETURN NEW;
END $$;
DROP TRIGGER IF EXISTS trg_battle_maps_rev ON public.battle_maps;
CREATE TRIGGER trg_battle_maps_rev BEFORE UPDATE ON public.battle_maps FOR EACH ROW EXECUTE FUNCTION public.battle_map_rev();

-- 7. Fog check: is this spot in a cell the players can see? -------------------------
CREATE OR REPLACE FUNCTION public.battle_cell_open(_fog bytea, _cols integer, _rows integer, _x double precision, _y double precision)
RETURNS boolean LANGUAGE sql IMMUTABLE AS $$
  SELECT CASE
    WHEN _x < 0 OR _y < 0 OR _x >= _cols OR _y >= _rows THEN false
    WHEN octet_length(_fog) * 8 <= floor(_y)::int * _cols + floor(_x)::int THEN false
    ELSE get_bit(_fog, floor(_y)::int * _cols + floor(_x)::int) = 1
  END
$$;

-- 8. What a player may see of a shared map ----------------------------------------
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
      'fog', encode(m.fog, 'hex'), 'players_move', m.players_move, 'rev', m.rev),
    'active_combatant_id', active,
    'tokens', COALESCE((
      SELECT jsonb_agg(jsonb_build_object(
        'id', t.id, 'name', CASE WHEN t.name_hidden AND t.owner_user_id IS DISTINCT FROM me THEN '?' ELSE t.name END,
        'kind', t.kind, 'x', t.x, 'y', t.y, 'size', t.size, 'color', t.color, 'icon', t.icon,
        'character_id', t.character_id, 'combatant_id', t.combatant_id,
        'mine', t.owner_user_id = me) ORDER BY t.created_at)
      FROM public.battle_tokens t
      WHERE t.map_id = m.id AND NOT t.hidden
        AND (t.owner_user_id = me OR NOT m.fog_enabled OR public.battle_cell_open(m.fog, m.cols, m.rows, t.x, t.y))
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
    ), '[]'::jsonb)
  );
END $$;

-- 9. What players can change --------------------------------------------------------
-- Move a token you own (the DM can move any token).
CREATE OR REPLACE FUNCTION public.move_battle_token(_token_id uuid, _x double precision, _y double precision)
RETURNS void LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE t public.battle_tokens%ROWTYPE; m public.battle_maps%ROWTYPE;
BEGIN
  SELECT * INTO t FROM public.battle_tokens WHERE id = _token_id;
  IF NOT FOUND THEN RAISE EXCEPTION 'Token not found'; END IF;
  SELECT * INTO m FROM public.battle_maps WHERE id = t.map_id;
  IF NOT public.is_campaign_dm(m.campaign_id) THEN
    IF t.owner_user_id IS DISTINCT FROM auth.uid() OR t.hidden OR NOT m.shared OR NOT m.players_move
       OR NOT public.is_campaign_member(m.campaign_id) THEN
      RAISE EXCEPTION 'You can only move your own token while the DM allows it';
    END IF;
  END IF;
  IF _x IS NULL OR _y IS NULL OR _x < 0 OR _y < 0 OR _x > m.cols OR _y > m.rows THEN
    RAISE EXCEPTION 'That spot is off the map';
  END IF;
  UPDATE public.battle_tokens SET x = _x, y = _y WHERE id = _token_id;
END $$;

-- Draw on the shared map (lines, paths, spell areas). Players can't make DM-only marks.
CREATE OR REPLACE FUNCTION public.add_battle_mark(_map_id uuid, _kind text, _points jsonb, _color text, _width real, _label text)
RETURNS uuid LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE m public.battle_maps%ROWTYPE; new_id uuid;
BEGIN
  SELECT * INTO m FROM public.battle_maps WHERE id = _map_id;
  IF NOT FOUND OR NOT (public.is_campaign_dm(m.campaign_id) OR (m.shared AND public.is_campaign_member(m.campaign_id))) THEN
    RAISE EXCEPTION 'You can only draw on the map your DM is showing';
  END IF;
  IF (SELECT count(*) FROM public.battle_marks WHERE map_id = _map_id AND author_id = auth.uid()) >= 200 THEN
    RAISE EXCEPTION 'You have 200 drawings on this map. Remove some first';
  END IF;
  INSERT INTO public.battle_marks (map_id, campaign_id, author_id, kind, points, color, width, label, dm_only)
  VALUES (_map_id, m.campaign_id, auth.uid(), _kind, _points, COALESCE(_color, '#ff6a00'), COALESCE(_width, 0.12), COALESCE(left(_label, 60), ''), false)
  RETURNING id INTO new_id;
  RETURN new_id;
END $$;

-- Remove your own drawing (the DM can remove any).
CREATE OR REPLACE FUNCTION public.remove_battle_mark(_mark_id uuid)
RETURNS void LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE k public.battle_marks%ROWTYPE;
BEGIN
  SELECT * INTO k FROM public.battle_marks WHERE id = _mark_id;
  IF NOT FOUND THEN RETURN; END IF;
  IF k.author_id IS DISTINCT FROM auth.uid() AND NOT public.is_campaign_dm(k.campaign_id) THEN
    RAISE EXCEPTION 'You can only remove your own drawings';
  END IF;
  DELETE FROM public.battle_marks WHERE id = _mark_id;
END $$;

-- Show one map to the players (and stop showing the others), or hide it.
CREATE OR REPLACE FUNCTION public.share_battle_map(_map_id uuid, _on boolean)
RETURNS void LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE c uuid;
BEGIN
  SELECT campaign_id INTO c FROM public.battle_maps WHERE id = _map_id;
  IF c IS NULL OR NOT public.is_campaign_dm(c) THEN RAISE EXCEPTION 'Only the DM can show a map'; END IF;
  IF _on THEN UPDATE public.battle_maps SET shared = false WHERE campaign_id = c AND shared AND id <> _map_id; END IF;
  UPDATE public.battle_maps SET shared = _on WHERE id = _map_id;
END $$;

REVOKE EXECUTE ON FUNCTION public.player_battle_view(uuid) FROM PUBLIC, anon;
REVOKE EXECUTE ON FUNCTION public.move_battle_token(uuid, double precision, double precision) FROM PUBLIC, anon;
REVOKE EXECUTE ON FUNCTION public.add_battle_mark(uuid, text, jsonb, text, real, text) FROM PUBLIC, anon;
REVOKE EXECUTE ON FUNCTION public.remove_battle_mark(uuid) FROM PUBLIC, anon;
REVOKE EXECUTE ON FUNCTION public.share_battle_map(uuid, boolean) FROM PUBLIC, anon;
REVOKE EXECUTE ON FUNCTION public.battle_child_fit() FROM PUBLIC, anon, authenticated;
REVOKE EXECUTE ON FUNCTION public.battle_mark_fit() FROM PUBLIC, anon, authenticated;
REVOKE EXECUTE ON FUNCTION public.battle_bump_rev() FROM PUBLIC, anon, authenticated;
REVOKE EXECUTE ON FUNCTION public.battle_map_rev() FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.player_battle_view(uuid) TO authenticated;
GRANT EXECUTE ON FUNCTION public.move_battle_token(uuid, double precision, double precision) TO authenticated;
GRANT EXECUTE ON FUNCTION public.add_battle_mark(uuid, text, jsonb, text, real, text) TO authenticated;
GRANT EXECUTE ON FUNCTION public.remove_battle_mark(uuid) TO authenticated;
GRANT EXECUTE ON FUNCTION public.share_battle_map(uuid, boolean) TO authenticated;

-- 10. Storage rules for the pictures -----------------------------------------------
-- Files live at <campaign id>/<map id>/<file>. The DM can do anything in their
-- campaign's folder. Players can read only the fog-painted copy of the shared map.
DROP POLICY IF EXISTS "DM manages battle map pictures" ON storage.objects;
CREATE POLICY "DM manages battle map pictures" ON storage.objects FOR ALL TO authenticated
  USING (
    bucket_id = 'battle-maps'
    AND EXISTS (SELECT 1 FROM public.campaigns c WHERE c.id::text = (storage.foldername(objects.name))[1] AND c.dm_user_id = auth.uid())
  )
  WITH CHECK (
    bucket_id = 'battle-maps'
    AND EXISTS (SELECT 1 FROM public.campaigns c WHERE c.id::text = (storage.foldername(objects.name))[1] AND c.dm_user_id = auth.uid())
  );
DROP POLICY IF EXISTS "Members read the shared battle map picture" ON storage.objects;
CREATE POLICY "Members read the shared battle map picture" ON storage.objects FOR SELECT TO authenticated
  USING (
    bucket_id = 'battle-maps'
    AND EXISTS (
      SELECT 1 FROM public.battle_maps m
       WHERE m.player_image_path = objects.name AND m.shared
         AND m.campaign_id::text = (storage.foldername(objects.name))[1]
         AND public.is_campaign_member(m.campaign_id)
    )
  );

-- 11. Live updates ---------------------------------------------------------------
DO $$ BEGIN ALTER PUBLICATION supabase_realtime ADD TABLE public.battle_maps; EXCEPTION WHEN duplicate_object OR undefined_object THEN NULL; END $$;
DO $$ BEGIN ALTER PUBLICATION supabase_realtime ADD TABLE public.battle_tokens; EXCEPTION WHEN duplicate_object OR undefined_object THEN NULL; END $$;
DO $$ BEGIN ALTER PUBLICATION supabase_realtime ADD TABLE public.battle_pins; EXCEPTION WHEN duplicate_object OR undefined_object THEN NULL; END $$;
DO $$ BEGIN ALTER PUBLICATION supabase_realtime ADD TABLE public.battle_marks; EXCEPTION WHEN duplicate_object OR undefined_object THEN NULL; END $$;

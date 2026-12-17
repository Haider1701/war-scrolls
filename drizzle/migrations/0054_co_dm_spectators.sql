-- Co-DMs and spectators.
-- A co-DM helps run a campaign: everything that checks is_campaign_dm() now lets them in.
-- The campaign's owner (campaigns.dm_user_id) alone keeps: campaign settings and deletion,
-- inviting/removing co-DMs and spectators, player sheets shared with the DM, sheet reviews,
-- Discord and the AI tools.
-- A spectator only watches: the shared battle map (same view as a player with no token),
-- the turn order and the party's health, through spectator_view(). Nothing else.

CREATE TABLE IF NOT EXISTS public.campaign_co_dms (
  campaign_id uuid NOT NULL REFERENCES public.campaigns(id) ON DELETE CASCADE,
  user_id uuid NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  added_at timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (campaign_id, user_id)
);
CREATE INDEX IF NOT EXISTS campaign_co_dms_user ON public.campaign_co_dms (user_id);

CREATE TABLE IF NOT EXISTS public.campaign_spectators (
  campaign_id uuid NOT NULL REFERENCES public.campaigns(id) ON DELETE CASCADE,
  user_id uuid NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  added_at timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (campaign_id, user_id)
);
CREATE INDEX IF NOT EXISTS campaign_spectators_user ON public.campaign_spectators (user_id);

-- Invite codes live apart from campaigns, because players can read the campaigns row.
CREATE TABLE IF NOT EXISTS public.campaign_access_codes (
  campaign_id uuid PRIMARY KEY REFERENCES public.campaigns(id) ON DELETE CASCADE,
  co_dm_code text UNIQUE CHECK (co_dm_code ~ '^[A-Z0-9]{8}$'),
  co_dm_code_until timestamptz,
  spectate_code text UNIQUE CHECK (spectate_code ~ '^[A-Z0-9]{8}$'),
  updated_at timestamptz NOT NULL DEFAULT now()
);

ALTER TABLE public.campaign_co_dms ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.campaign_spectators ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.campaign_access_codes ENABLE ROW LEVEL SECURITY;
GRANT SELECT, DELETE ON public.campaign_co_dms, public.campaign_spectators TO authenticated;
GRANT SELECT ON public.campaign_access_codes TO authenticated;
GRANT ALL ON public.campaign_co_dms, public.campaign_spectators, public.campaign_access_codes TO service_role;

CREATE OR REPLACE FUNCTION public.is_campaign_owner(_campaign_id uuid)
RETURNS boolean LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public AS $$
  SELECT EXISTS (SELECT 1 FROM public.campaigns WHERE id = _campaign_id AND dm_user_id = auth.uid())
$$;
CREATE OR REPLACE FUNCTION public.is_campaign_co_dm(_campaign_id uuid)
RETURNS boolean LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public AS $$
  SELECT EXISTS (SELECT 1 FROM public.campaign_co_dms WHERE campaign_id = _campaign_id AND user_id = auth.uid())
$$;
CREATE OR REPLACE FUNCTION public.is_campaign_spectator(_campaign_id uuid)
RETURNS boolean LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public AS $$
  SELECT EXISTS (SELECT 1 FROM public.campaign_spectators WHERE campaign_id = _campaign_id AND user_id = auth.uid())
$$;
-- The one change that gives co-DMs the DM's powers.
CREATE OR REPLACE FUNCTION public.is_campaign_dm(_campaign_id uuid)
RETURNS boolean LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public AS $$
  SELECT EXISTS (SELECT 1 FROM public.campaigns WHERE id = _campaign_id AND dm_user_id = auth.uid())
      OR EXISTS (SELECT 1 FROM public.campaign_co_dms WHERE campaign_id = _campaign_id AND user_id = auth.uid())
$$;
REVOKE EXECUTE ON FUNCTION public.is_campaign_owner(uuid), public.is_campaign_co_dm(uuid), public.is_campaign_spectator(uuid) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.is_campaign_owner(uuid), public.is_campaign_co_dm(uuid), public.is_campaign_spectator(uuid) TO authenticated, service_role;
REVOKE EXECUTE ON FUNCTION public.is_campaign_dm(uuid) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.is_campaign_dm(uuid) TO authenticated, service_role;

DROP POLICY IF EXISTS "dm team sees co-dms" ON public.campaign_co_dms;
CREATE POLICY "dm team sees co-dms" ON public.campaign_co_dms FOR SELECT TO authenticated
  USING (user_id = auth.uid() OR public.is_campaign_dm(campaign_id) OR public.is_campaign_member(campaign_id));
DROP POLICY IF EXISTS "owner removes co-dms, co-dm leaves" ON public.campaign_co_dms;
CREATE POLICY "owner removes co-dms, co-dm leaves" ON public.campaign_co_dms FOR DELETE TO authenticated
  USING (user_id = auth.uid() OR public.is_campaign_owner(campaign_id));
DROP POLICY IF EXISTS "dm team sees spectators" ON public.campaign_spectators;
CREATE POLICY "dm team sees spectators" ON public.campaign_spectators FOR SELECT TO authenticated
  USING (user_id = auth.uid() OR public.is_campaign_dm(campaign_id));
DROP POLICY IF EXISTS "dm team removes spectators, spectator leaves" ON public.campaign_spectators;
CREATE POLICY "dm team removes spectators, spectator leaves" ON public.campaign_spectators FOR DELETE TO authenticated
  USING (user_id = auth.uid() OR public.is_campaign_dm(campaign_id));
DROP POLICY IF EXISTS "owner reads codes" ON public.campaign_access_codes;
CREATE POLICY "owner reads codes" ON public.campaign_access_codes FOR SELECT TO authenticated
  USING (public.is_campaign_owner(campaign_id));

-- Co-DMs read the campaign row; names of the DM team and the party are readable to each other.
DROP POLICY IF EXISTS "co-dms read campaign" ON public.campaigns;
CREATE POLICY "co-dms read campaign" ON public.campaigns FOR SELECT TO authenticated
  USING (public.is_campaign_co_dm(id));

CREATE OR REPLACE FUNCTION public.shares_campaign_with_co_dm(_other uuid)
RETURNS boolean LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public AS $$
  -- I'm a co-DM and they're the owner, a co-DM or a player there; or they're a co-DM where I play, own or co-DM.
  SELECT EXISTS (
    SELECT 1 FROM public.campaign_co_dms d JOIN public.campaigns c ON c.id = d.campaign_id
     WHERE d.user_id = auth.uid()
       AND (c.dm_user_id = _other
         OR EXISTS (SELECT 1 FROM public.campaign_co_dms o WHERE o.campaign_id = c.id AND o.user_id = _other)
         OR EXISTS (SELECT 1 FROM public.campaign_members m WHERE m.campaign_id = c.id AND m.player_user_id = _other))
  ) OR EXISTS (
    SELECT 1 FROM public.campaign_co_dms d JOIN public.campaigns c ON c.id = d.campaign_id
     WHERE d.user_id = _other
       AND (c.dm_user_id = auth.uid()
         OR EXISTS (SELECT 1 FROM public.campaign_members m WHERE m.campaign_id = c.id AND m.player_user_id = auth.uid()))
  )
$$;
REVOKE EXECUTE ON FUNCTION public.shares_campaign_with_co_dm(uuid) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.shares_campaign_with_co_dm(uuid) TO authenticated, service_role;
DROP POLICY IF EXISTS "profiles readable to the dm team" ON public.user_profiles;
CREATE POLICY "profiles readable to the dm team" ON public.user_profiles FOR SELECT TO authenticated
  USING (public.shares_campaign_with_co_dm(user_id));

-- Pictures: co-DMs manage battle map and handout pictures like the DM; spectators see the shared map picture.
DROP POLICY IF EXISTS "Co-DMs manage battle map pictures" ON storage.objects;
CREATE POLICY "Co-DMs manage battle map pictures" ON storage.objects FOR ALL TO authenticated
  USING (bucket_id = 'battle-maps' AND public.is_campaign_co_dm(((storage.foldername(objects.name))[1])::uuid))
  WITH CHECK (bucket_id = 'battle-maps' AND public.is_campaign_co_dm(((storage.foldername(objects.name))[1])::uuid));
DROP POLICY IF EXISTS "Co-DMs manage handout pictures" ON storage.objects;
CREATE POLICY "Co-DMs manage handout pictures" ON storage.objects FOR ALL TO authenticated
  USING (bucket_id = 'handouts' AND public.is_campaign_co_dm(((storage.foldername(objects.name))[1])::uuid))
  WITH CHECK (bucket_id = 'handouts' AND public.is_campaign_co_dm(((storage.foldername(objects.name))[1])::uuid));
DROP POLICY IF EXISTS "Spectators read the shared battle map picture" ON storage.objects;
CREATE POLICY "Spectators read the shared battle map picture" ON storage.objects FOR SELECT TO authenticated
  USING (bucket_id = 'battle-maps' AND EXISTS (
    SELECT 1 FROM public.battle_maps m
     WHERE m.player_image_path = objects.name AND m.shared
       AND m.campaign_id::text = (storage.foldername(objects.name))[1]
       AND public.is_campaign_spectator(m.campaign_id)));

-- Owner makes, replaces or clears an invite code. kind: 'co_dm' (valid 7 days) or 'spectate'.
CREATE OR REPLACE FUNCTION public.set_campaign_code(_campaign_id uuid, _kind text, _on boolean DEFAULT true)
RETURNS text LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE
  code text;
  tries int := 0;
BEGIN
  IF NOT public.is_campaign_owner(_campaign_id) THEN RAISE EXCEPTION 'Only the campaign''s main DM can do that' USING ERRCODE = '42501'; END IF;
  IF _kind NOT IN ('co_dm', 'spectate') THEN RAISE EXCEPTION 'Unknown kind of invite'; END IF;
  INSERT INTO public.campaign_access_codes (campaign_id) VALUES (_campaign_id) ON CONFLICT DO NOTHING;
  IF NOT _on THEN
    IF _kind = 'co_dm' THEN UPDATE public.campaign_access_codes SET co_dm_code = NULL, co_dm_code_until = NULL, updated_at = now() WHERE campaign_id = _campaign_id;
    ELSE UPDATE public.campaign_access_codes SET spectate_code = NULL, updated_at = now() WHERE campaign_id = _campaign_id; END IF;
    RETURN NULL;
  END IF;
  LOOP
    SELECT string_agg(substr('ABCDEFGHJKMNPQRSTUVWXYZ23456789', 1 + get_byte(b, i) % 31, 1), '' ORDER BY i)
      INTO code FROM (SELECT uuid_send(gen_random_uuid()) AS b) r, generate_series(0, 7) i;
    tries := tries + 1;
    EXIT WHEN char_length(code) = 8 AND NOT EXISTS (SELECT 1 FROM public.campaign_access_codes WHERE co_dm_code = code OR spectate_code = code);
    IF tries > 20 THEN RAISE EXCEPTION 'Couldn''t make a code, try again'; END IF;
  END LOOP;
  IF _kind = 'co_dm' THEN
    UPDATE public.campaign_access_codes SET co_dm_code = code, co_dm_code_until = now() + interval '7 days', updated_at = now() WHERE campaign_id = _campaign_id;
  ELSE
    UPDATE public.campaign_access_codes SET spectate_code = code, updated_at = now() WHERE campaign_id = _campaign_id;
  END IF;
  RETURN code;
END $$;

-- Someone uses a code. Returns the campaign id and what they became.
CREATE OR REPLACE FUNCTION public.use_campaign_code(_code text)
RETURNS TABLE (campaign_id uuid, campaign_name text, joined_as text)
LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE
  me uuid := auth.uid();
  k public.campaign_access_codes%ROWTYPE;
  c public.campaigns%ROWTYPE;
  clean text := upper(regexp_replace(coalesce(_code, ''), '[^A-Za-z0-9]', '', 'g'));
  role text;
BEGIN
  IF me IS NULL THEN RAISE EXCEPTION 'Sign in first' USING ERRCODE = '42501'; END IF;
  IF char_length(clean) <> 8 THEN RAISE EXCEPTION 'That code doesn''t look right. It has 8 letters and numbers.'; END IF;
  SELECT * INTO k FROM public.campaign_access_codes a WHERE a.co_dm_code = clean OR a.spectate_code = clean;
  IF NOT FOUND THEN RAISE EXCEPTION 'No campaign has that code. Check it with your DM.'; END IF;
  SELECT * INTO c FROM public.campaigns WHERE id = k.campaign_id;
  IF c.dm_user_id = me THEN RAISE EXCEPTION 'That''s your own campaign.'; END IF;
  IF k.co_dm_code = clean THEN
    IF k.co_dm_code_until IS NOT NULL AND k.co_dm_code_until < now() THEN RAISE EXCEPTION 'That co-DM code has run out. Ask the DM for a new one.'; END IF;
    IF EXISTS (SELECT 1 FROM public.campaign_members m WHERE m.campaign_id = c.id AND m.player_user_id = me) THEN
      RAISE EXCEPTION 'You play in this campaign. Leave it as a player first, then join as co-DM.';
    END IF;
    IF (SELECT count(*) FROM public.campaign_co_dms d WHERE d.campaign_id = c.id) >= 3 THEN RAISE EXCEPTION 'This campaign already has 3 co-DMs.'; END IF;
    INSERT INTO public.campaign_co_dms (campaign_id, user_id) VALUES (c.id, me) ON CONFLICT DO NOTHING;
    DELETE FROM public.campaign_spectators s WHERE s.campaign_id = c.id AND s.user_id = me;
    -- One use: the owner makes a new code for the next co-DM.
    UPDATE public.campaign_access_codes SET co_dm_code = NULL, co_dm_code_until = NULL, updated_at = now() WHERE campaign_access_codes.campaign_id = c.id;
    role := 'co_dm';
  ELSE
    IF EXISTS (SELECT 1 FROM public.campaign_co_dms d WHERE d.campaign_id = c.id AND d.user_id = me) THEN RAISE EXCEPTION 'You''re already a co-DM there.'; END IF;
    IF (SELECT count(*) FROM public.campaign_spectators s WHERE s.campaign_id = c.id) >= 50 THEN RAISE EXCEPTION 'This campaign has 50 spectators already.'; END IF;
    INSERT INTO public.campaign_spectators (campaign_id, user_id) VALUES (c.id, me) ON CONFLICT DO NOTHING;
    role := 'spectator';
  END IF;
  RETURN QUERY SELECT c.id, c.name, role;
END $$;

-- People on the DM team and spectators, with names, for the owner's and co-DMs' settings card.
CREATE OR REPLACE FUNCTION public.campaign_helpers(_campaign_id uuid)
RETURNS TABLE (user_id uuid, display_name text, role text, added_at timestamptz)
LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public AS $$
  SELECT d.user_id, coalesce(p.display_name, 'Adventurer'), 'co_dm', d.added_at
    FROM public.campaign_co_dms d LEFT JOIN public.user_profiles p ON p.user_id = d.user_id
   WHERE d.campaign_id = _campaign_id AND public.is_campaign_dm(_campaign_id)
  UNION ALL
  SELECT s.user_id, coalesce(p.display_name, 'Adventurer'), 'spectator', s.added_at
    FROM public.campaign_spectators s LEFT JOIN public.user_profiles p ON p.user_id = s.user_id
   WHERE s.campaign_id = _campaign_id AND public.is_campaign_dm(_campaign_id)
  ORDER BY 3, 4
$$;

-- Campaigns I watch.
CREATE OR REPLACE FUNCTION public.my_spectated_campaigns()
RETURNS TABLE (campaign_id uuid, name text, dm_name text)
LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public AS $$
  SELECT c.id, c.name, coalesce(p.display_name, 'DM')
    FROM public.campaign_spectators s JOIN public.campaigns c ON c.id = s.campaign_id
    LEFT JOIN public.user_profiles p ON p.user_id = c.dm_user_id
   WHERE s.user_id = auth.uid()
   ORDER BY s.added_at DESC
$$;

-- What a spectator sees: the shared map's id, the party's health in words, and the turn order.
CREATE OR REPLACE FUNCTION public.spectator_view(_campaign_id uuid)
RETURNS jsonb LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path = public AS $$
DECLARE
  c public.campaigns%ROWTYPE;
  s public.combat_sessions%ROWTYPE;
BEGIN
  IF NOT (public.is_campaign_spectator(_campaign_id) OR public.is_campaign_dm(_campaign_id)) THEN RETURN NULL; END IF;
  SELECT * INTO c FROM public.campaigns WHERE id = _campaign_id;
  SELECT * INTO s FROM public.combat_sessions cs WHERE cs.campaign_id = _campaign_id AND cs.is_active ORDER BY cs.updated_at DESC LIMIT 1;
  RETURN jsonb_build_object(
    'campaign', jsonb_build_object('id', c.id, 'name', c.name),
    'map_id', (SELECT m.id FROM public.battle_maps m WHERE m.campaign_id = _campaign_id AND m.shared ORDER BY m.updated_at DESC NULLS LAST LIMIT 1),
    'party', COALESCE((
      SELECT jsonb_agg(jsonb_build_object(
        'name', coalesce(nullif(ch.name, ''), 'Hero'), 'class_level', ch.class_level, 'image_url', nullif(ch.image_url, ''),
        'health', CASE WHEN coalesce(ch.hp_current, 0) <= 0 THEN 'Down'
                       WHEN ch.hp_max > 0 AND ch.hp_current * 2 <= ch.hp_max THEN 'Bloodied' ELSE 'Healthy' END
      ) ORDER BY ch.name)
      FROM public.campaign_members mm JOIN public.characters ch ON ch.id = mm.character_id
      WHERE mm.campaign_id = _campaign_id), '[]'::jsonb),
    'combat', CASE WHEN s.id IS NULL THEN NULL ELSE jsonb_build_object(
      'name', s.name, 'round', s.round_number, 'turn_index', s.current_turn_index,
      'order', COALESCE((
        SELECT jsonb_agg(jsonb_build_object(
          'name', x.name, 'type', x.combatant_type, 'defeated', x.is_defeated,
          'health', CASE WHEN x.is_defeated OR x.hp_current <= 0 THEN 'Down'
                         WHEN x.hp_max > 0 AND x.hp_current * 2 <= x.hp_max THEN 'Bloodied' ELSE 'Healthy' END
        ) ORDER BY x.turn_order)
        FROM public.combat_combatants x WHERE x.combat_session_id = s.id), '[]'::jsonb)) END
  );
END $$;

REVOKE EXECUTE ON FUNCTION public.set_campaign_code(uuid, text, boolean), public.use_campaign_code(text),
  public.campaign_helpers(uuid), public.my_spectated_campaigns(), public.spectator_view(uuid) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.set_campaign_code(uuid, text, boolean), public.use_campaign_code(text),
  public.campaign_helpers(uuid), public.my_spectated_campaigns(), public.spectator_view(uuid) TO authenticated, service_role;

-- Same as 0018's player_battle_view, with spectators allowed to watch a shared map.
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
  -- Spectators get the same view as a player who has no token.
  IF NOT is_dm AND NOT (m.shared AND (public.is_campaign_member(m.campaign_id) OR public.is_campaign_spectator(m.campaign_id))) THEN RETURN NULL; END IF;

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
REVOKE EXECUTE ON FUNCTION public.player_battle_view(uuid) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.player_battle_view(uuid) TO authenticated;
--> statement-breakpoint
-- If the "verified accounts only" rule is already in the database, give the
-- new tables from 0050-0054 the same rule. Does nothing when it isn't there.
DO $$
DECLARE t text;
BEGIN
  IF to_regprocedure('public.require_verified_account(regclass)') IS NULL THEN RETURN; END IF;
  FOREACH t IN ARRAY ARRAY['handout_locks','handout_guesses','campaign_shops','campaign_shop_items',
    'campaign_shop_sales','character_companions','campaign_memorials','campaign_co_dms',
    'campaign_spectators','campaign_access_codes'] LOOP
    IF to_regclass('public.' || t) IS NOT NULL THEN
      PERFORM public.require_verified_account(('public.' || t)::regclass);
    END IF;
  END LOOP;
END $$;

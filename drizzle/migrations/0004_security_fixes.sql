-- Security fixes from the Ember Chronicle bug review (Dec 2026).
-- 1) Players can only attach characters they own to a campaign membership.
-- 2) Campaigns (and their join codes) are visible only to their DM and members;
--    joining goes through join_campaign(), which checks the code.
-- 3) Only the DM of a campaign a character belongs to can approve or deny that
--    character's homebrew spells, and only the approval flags can change.
-- 4) Handout image storage rules compare against the file path (objects.name),
--    not the campaign's name.

-- ---------------------------------------------------------------------------
-- 1) Campaign members: character must belong to the player
-- ---------------------------------------------------------------------------

-- Detach any membership that points at someone else's character.
-- (Setting character_id to NULL also removes the party_status row via trigger.)
UPDATE public.campaign_members m
SET character_id = NULL, share_sheet_with_dm = false
WHERE m.character_id IS NOT NULL
  AND NOT EXISTS (
    SELECT 1 FROM public.characters c
    WHERE c.id = m.character_id AND c.user_id = m.player_user_id
  );

-- Players no longer insert memberships directly; they join with join_campaign().
DROP POLICY IF EXISTS "player joins as self" ON public.campaign_members;
REVOKE INSERT ON public.campaign_members FROM anon, authenticated;

DROP POLICY IF EXISTS "player updates own membership" ON public.campaign_members;
CREATE POLICY "player updates own membership"
  ON public.campaign_members FOR UPDATE TO authenticated
  USING (auth.uid() = player_user_id)
  WITH CHECK (
    auth.uid() = player_user_id
    AND (character_id IS NULL OR public.is_character_owner(character_id))
  );

-- Players may only change which character they bring and whether they share it.
REVOKE UPDATE ON public.campaign_members FROM anon, authenticated;
GRANT UPDATE (character_id, share_sheet_with_dm) ON public.campaign_members TO authenticated;

-- ---------------------------------------------------------------------------
-- 2) Campaigns: hide from non-members, join by code through functions
-- ---------------------------------------------------------------------------

DROP POLICY IF EXISTS "campaigns readable by any authenticated user" ON public.campaigns;
DROP POLICY IF EXISTS "members and DM read campaign" ON public.campaigns;
CREATE POLICY "members and DM read campaign"
  ON public.campaigns FOR SELECT TO authenticated
  USING (dm_user_id = auth.uid() OR public.is_campaign_member(id));

-- Preview a campaign by its join code. Returns only what the join screen shows.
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
    AND c.join_code = upper(trim(_code))
  LIMIT 1
$$;
REVOKE EXECUTE ON FUNCTION public.preview_campaign(text) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.preview_campaign(text) TO authenticated;

-- Join a campaign by its join code, optionally bringing one of your own characters.
-- Returns the new membership id.
CREATE OR REPLACE FUNCTION public.join_campaign(_code text, _character_id uuid)
RETURNS uuid
LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE
  uid uuid := auth.uid();
  camp public.campaigns;
  mid uuid;
BEGIN
  IF uid IS NULL THEN RAISE EXCEPTION 'You need to be signed in to join a campaign.'; END IF;

  SELECT * INTO camp FROM public.campaigns WHERE join_code = upper(trim(_code));
  IF NOT FOUND THEN RAISE EXCEPTION 'No campaign with that code.'; END IF;
  IF camp.dm_user_id = uid THEN RAISE EXCEPTION 'That''s your own campaign.'; END IF;
  IF EXISTS (SELECT 1 FROM public.campaign_members WHERE campaign_id = camp.id AND player_user_id = uid) THEN
    RAISE EXCEPTION 'You already joined this campaign.';
  END IF;
  IF _character_id IS NOT NULL AND NOT EXISTS (
    SELECT 1 FROM public.characters WHERE id = _character_id AND user_id = uid
  ) THEN
    RAISE EXCEPTION 'That character isn''t yours.';
  END IF;

  INSERT INTO public.campaign_members (campaign_id, player_user_id, character_id, share_sheet_with_dm)
  VALUES (camp.id, uid, _character_id, false)
  RETURNING id INTO mid;
  RETURN mid;
END $$;
REVOKE EXECUTE ON FUNCTION public.join_campaign(text, uuid) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.join_campaign(text, uuid) TO authenticated;

-- ---------------------------------------------------------------------------
-- 3) Homebrew spell review: only the character's campaign DM, only the flags
-- ---------------------------------------------------------------------------

DROP POLICY IF EXISTS "GM can review homebrew spells" ON public.spells;

CREATE OR REPLACE FUNCTION public.review_homebrew(_spell_id uuid, _approve boolean)
RETURNS void
LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
BEGIN
  IF NOT EXISTS (
    SELECT 1
    FROM public.spells s
    JOIN public.campaign_members m ON m.character_id = s.character_id
    JOIN public.campaigns c ON c.id = m.campaign_id
    WHERE s.id = _spell_id AND c.dm_user_id = auth.uid()
  ) THEN
    RAISE EXCEPTION 'Only the DM of this character''s campaign can review its spells.';
  END IF;

  UPDATE public.spells
  SET gm_approved = _approve, gm_denied = NOT _approve
  WHERE id = _spell_id;
END $$;
REVOKE EXECUTE ON FUNCTION public.review_homebrew(uuid, boolean) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.review_homebrew(uuid, boolean) TO authenticated;

-- ---------------------------------------------------------------------------
-- 4) Handout image storage: compare against objects.name (the file path)
-- ---------------------------------------------------------------------------

DROP POLICY IF EXISTS "Campaign DM uploads handout images" ON storage.objects;
CREATE POLICY "Campaign DM uploads handout images" ON storage.objects FOR INSERT TO authenticated
  WITH CHECK (
    bucket_id = 'handouts'
    AND EXISTS (SELECT 1 FROM public.campaigns c
                WHERE c.id::text = (storage.foldername(objects.name))[1]
                  AND c.dm_user_id = auth.uid())
  );

DROP POLICY IF EXISTS "Campaign DM updates handout images" ON storage.objects;
CREATE POLICY "Campaign DM updates handout images" ON storage.objects FOR UPDATE TO authenticated
  USING (
    bucket_id = 'handouts'
    AND EXISTS (SELECT 1 FROM public.campaigns c
                WHERE c.id::text = (storage.foldername(objects.name))[1]
                  AND c.dm_user_id = auth.uid())
  )
  WITH CHECK (
    bucket_id = 'handouts'
    AND EXISTS (SELECT 1 FROM public.campaigns c
                WHERE c.id::text = (storage.foldername(objects.name))[1]
                  AND c.dm_user_id = auth.uid())
  );

DROP POLICY IF EXISTS "Campaign DM deletes handout images" ON storage.objects;
CREATE POLICY "Campaign DM deletes handout images" ON storage.objects FOR DELETE TO authenticated
  USING (
    bucket_id = 'handouts'
    AND EXISTS (SELECT 1 FROM public.campaigns c
                WHERE c.id::text = (storage.foldername(objects.name))[1]
                  AND c.dm_user_id = auth.uid())
  );

DROP POLICY IF EXISTS "Campaign members read revealed handout images" ON storage.objects;
CREATE POLICY "Campaign members read revealed handout images" ON storage.objects FOR SELECT TO authenticated
  USING (
    bucket_id = 'handouts'
    AND EXISTS (
      SELECT 1 FROM public.campaigns c
      WHERE c.id::text = (storage.foldername(objects.name))[1]
        AND (
          c.dm_user_id = auth.uid()
          OR (
            public.is_campaign_member(c.id)
            AND (
              EXISTS (SELECT 1 FROM public.handouts h
                      WHERE h.campaign_id = c.id AND h.image_url = objects.name AND h.is_revealed)
              OR EXISTS (SELECT 1 FROM public.lore_pages l
                         WHERE l.campaign_id = c.id AND l.image_url = objects.name AND l.is_visible_to_players)
            )
          )
        )
    )
  );

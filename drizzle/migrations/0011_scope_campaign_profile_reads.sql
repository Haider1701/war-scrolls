DROP POLICY IF EXISTS "profiles readable by any authenticated user" ON public.user_profiles;

CREATE POLICY "profiles readable within shared campaigns"
  ON public.user_profiles FOR SELECT TO authenticated
  USING (
    (SELECT auth.uid()) = user_id
    OR EXISTS (
      SELECT 1
      FROM public.campaigns c
      WHERE c.dm_user_id = user_profiles.user_id
        AND public.is_campaign_member(c.id)
    )
    OR EXISTS (
      SELECT 1
      FROM public.campaign_members m
      JOIN public.campaigns c ON c.id = m.campaign_id
      WHERE m.player_user_id = user_profiles.user_id
        AND c.dm_user_id = (SELECT auth.uid())
    )
  );
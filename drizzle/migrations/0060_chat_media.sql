-- Photos and voice messages in campaign chat.
-- A private bucket, chat-media. Each file sits at
--   <campaign id>/<sender id>/<file>                  (party chat and lobby channels)
--   <campaign id>/<sender id>/to-<recipient id>/<file> (a secret message)
-- The app only ever shows these through short-lived signed links.
-- Who can read: verified accounts in that campaign (DM, co-DMs, players); a
-- secret message's file only by its sender and its recipient.
-- Who can upload: a verified account in the campaign, into its own folder only.
-- Who can delete: the sender, or the campaign's DM.
-- Safe to run more than once. Doesn't need 0058 or 0059.

INSERT INTO storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
VALUES ('chat-media', 'chat-media', false, 8388608,
        ARRAY['image/png', 'image/jpeg', 'image/webp', 'image/gif',
              'audio/webm', 'audio/ogg', 'audio/mp4', 'audio/mpeg', 'audio/aac'])
ON CONFLICT (id) DO UPDATE
  SET public = false, file_size_limit = EXCLUDED.file_size_limit, allowed_mime_types = EXCLUDED.allowed_mime_types;
--> statement-breakpoint
CREATE OR REPLACE FUNCTION public.try_uuid(_s text)
RETURNS uuid LANGUAGE plpgsql IMMUTABLE SET search_path = public, pg_temp AS $$
BEGIN
  RETURN _s::uuid;
EXCEPTION WHEN invalid_text_representation THEN
  RETURN NULL;
END $$;
--> statement-breakpoint
GRANT EXECUTE ON FUNCTION public.try_uuid(text) TO authenticated, service_role;
--> statement-breakpoint
DROP POLICY IF EXISTS "Campaign reads chat media" ON storage.objects;
--> statement-breakpoint
CREATE POLICY "Campaign reads chat media" ON storage.objects FOR SELECT TO authenticated
  USING (
    bucket_id = 'chat-media'
    AND public.is_verified_account()
    AND public.is_campaign_person(public.try_uuid((storage.foldername(objects.name))[1]), auth.uid())
    AND (
      array_length(storage.foldername(objects.name), 1) = 2
      OR (storage.foldername(objects.name))[2] = auth.uid()::text
      OR (storage.foldername(objects.name))[3] = 'to-' || auth.uid()::text
    )
  );
--> statement-breakpoint
DROP POLICY IF EXISTS "Campaign uploads chat media" ON storage.objects;
--> statement-breakpoint
CREATE POLICY "Campaign uploads chat media" ON storage.objects FOR INSERT TO authenticated
  WITH CHECK (
    bucket_id = 'chat-media'
    AND public.is_verified_account()
    AND (storage.foldername(objects.name))[2] = auth.uid()::text
    AND public.is_campaign_person(public.try_uuid((storage.foldername(objects.name))[1]), auth.uid())
    AND (
      array_length(storage.foldername(objects.name), 1) = 2
      OR (
        array_length(storage.foldername(objects.name), 1) = 3
        AND (storage.foldername(objects.name))[3] LIKE 'to-%'
        AND (storage.foldername(objects.name))[3] <> 'to-' || auth.uid()::text
        AND public.is_campaign_person(
              public.try_uuid((storage.foldername(objects.name))[1]),
              public.try_uuid(substr((storage.foldername(objects.name))[3], 4)))
      )
    )
  );
--> statement-breakpoint
DROP POLICY IF EXISTS "Sender or DM deletes chat media" ON storage.objects;
--> statement-breakpoint
CREATE POLICY "Sender or DM deletes chat media" ON storage.objects FOR DELETE TO authenticated
  USING (
    bucket_id = 'chat-media'
    AND (
      (storage.foldername(objects.name))[2] = auth.uid()::text
      OR public.is_campaign_dm(public.try_uuid((storage.foldername(objects.name))[1]))
    )
  );

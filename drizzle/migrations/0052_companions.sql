-- Mounts, pets, familiars and hirelings that belong to a character.
CREATE TABLE IF NOT EXISTS public.character_companions (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  character_id uuid NOT NULL REFERENCES public.characters(id) ON DELETE CASCADE,
  kind text NOT NULL DEFAULT 'companion' CHECK (kind IN ('mount', 'pet', 'familiar', 'hireling', 'companion')),
  name text NOT NULL CHECK (char_length(btrim(name)) BETWEEN 1 AND 80),
  creature text CHECK (creature IS NULL OR char_length(creature) <= 80),
  emoji text CHECK (emoji IS NULL OR char_length(emoji) <= 16),
  ac integer NOT NULL DEFAULT 10 CHECK (ac BETWEEN 0 AND 40),
  hp integer NOT NULL DEFAULT 1 CHECK (hp BETWEEN 0 AND 2000),
  hp_max integer NOT NULL DEFAULT 1 CHECK (hp_max BETWEEN 1 AND 2000),
  speed text CHECK (speed IS NULL OR char_length(speed) <= 60),
  carry_lb integer CHECK (carry_lb IS NULL OR carry_lb BETWEEN 0 AND 100000),
  attack text CHECK (attack IS NULL OR char_length(attack) <= 200),
  notes text CHECK (notes IS NULL OR char_length(notes) <= 2000),
  is_active boolean NOT NULL DEFAULT true,
  sort_order integer NOT NULL DEFAULT 0,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  CHECK (hp <= hp_max)
);
CREATE INDEX IF NOT EXISTS idx_companions_character ON public.character_companions(character_id, sort_order, created_at);
GRANT SELECT, INSERT, UPDATE, DELETE ON public.character_companions TO authenticated;
GRANT ALL ON public.character_companions TO service_role;
REVOKE ALL ON public.character_companions FROM anon;
ALTER TABLE public.character_companions ENABLE ROW LEVEL SECURITY;

-- At most 20 companions a character, checked here so a script can't add thousands.
CREATE OR REPLACE FUNCTION public.companions_limit()
RETURNS trigger LANGUAGE plpgsql SET search_path = public AS $$
BEGIN
  PERFORM 1 FROM public.characters WHERE id = NEW.character_id FOR UPDATE;
  IF (SELECT count(*) FROM public.character_companions WHERE character_id = NEW.character_id) >= 20 THEN
    RAISE EXCEPTION 'A character can have at most 20 companions';
  END IF;
  RETURN NEW;
END $$;
DROP TRIGGER IF EXISTS trg_companions_limit ON public.character_companions;
CREATE TRIGGER trg_companions_limit BEFORE INSERT ON public.character_companions
  FOR EACH ROW EXECUTE FUNCTION public.companions_limit();

DROP POLICY IF EXISTS "Owner manages companions" ON public.character_companions;
CREATE POLICY "Owner manages companions" ON public.character_companions FOR ALL TO authenticated
  USING (public.is_character_owner(character_id)) WITH CHECK (public.is_character_owner(character_id));
DROP POLICY IF EXISTS "DM reads shared companions" ON public.character_companions;
CREATE POLICY "DM reads shared companions" ON public.character_companions FOR SELECT TO authenticated
  USING (public.is_shared_with_dm(character_id));

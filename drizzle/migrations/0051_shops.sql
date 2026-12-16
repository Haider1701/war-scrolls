-- Shops and merchants. The DM stocks shops; players buy with their character's own coins
-- and sell items back. Buying and selling run on the server so coins, stock and the
-- inventory always change together.

CREATE TABLE IF NOT EXISTS public.campaign_shops (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  campaign_id uuid NOT NULL REFERENCES public.campaigns(id) ON DELETE CASCADE,
  name text NOT NULL CHECK (char_length(btrim(name)) BETWEEN 1 AND 120),
  keeper text CHECK (keeper IS NULL OR char_length(keeper) <= 120),
  description text CHECK (description IS NULL OR char_length(description) <= 2000),
  is_open boolean NOT NULL DEFAULT false,
  price_pct integer NOT NULL DEFAULT 100 CHECK (price_pct BETWEEN 10 AND 1000),
  buy_back_pct integer NOT NULL DEFAULT 50 CHECK (buy_back_pct BETWEEN 0 AND 100),
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS idx_shops_campaign ON public.campaign_shops(campaign_id, created_at);

CREATE TABLE IF NOT EXISTS public.campaign_shop_items (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  shop_id uuid NOT NULL REFERENCES public.campaign_shops(id) ON DELETE CASCADE,
  campaign_id uuid NOT NULL REFERENCES public.campaigns(id) ON DELETE CASCADE,
  name text NOT NULL CHECK (char_length(btrim(name)) BETWEEN 1 AND 120),
  price_cp bigint NOT NULL CHECK (price_cp BETWEEN 0 AND 10000000000),
  stock integer CHECK (stock IS NULL OR stock BETWEEN 0 AND 100000),
  weight numeric(8,2) NOT NULL DEFAULT 0 CHECK (weight BETWEEN 0 AND 10000),
  rarity text NOT NULL DEFAULT '' CHECK (rarity IN ('', 'common', 'uncommon', 'rare', 'very rare', 'legendary', 'artifact')),
  emoji text CHECK (emoji IS NULL OR char_length(emoji) <= 16),
  notes text CHECK (notes IS NULL OR char_length(notes) <= 500),
  created_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS idx_shop_items_shop ON public.campaign_shop_items(shop_id, name);

CREATE TABLE IF NOT EXISTS public.campaign_shop_sales (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  campaign_id uuid NOT NULL REFERENCES public.campaigns(id) ON DELETE CASCADE,
  shop_id uuid REFERENCES public.campaign_shops(id) ON DELETE SET NULL,
  user_id uuid NOT NULL,
  character_id uuid REFERENCES public.characters(id) ON DELETE SET NULL,
  character_name text NOT NULL,
  kind text NOT NULL CHECK (kind IN ('buy', 'sell')),
  item_name text NOT NULL,
  quantity integer NOT NULL,
  total_cp bigint NOT NULL,
  created_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS idx_shop_sales_campaign ON public.campaign_shop_sales(campaign_id, created_at DESC);

GRANT SELECT, INSERT, UPDATE, DELETE ON public.campaign_shops, public.campaign_shop_items TO authenticated;
GRANT SELECT, DELETE ON public.campaign_shop_sales TO authenticated;
GRANT ALL ON public.campaign_shops, public.campaign_shop_items, public.campaign_shop_sales TO service_role;
REVOKE ALL ON public.campaign_shops, public.campaign_shop_items, public.campaign_shop_sales FROM anon;
ALTER TABLE public.campaign_shops ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.campaign_shop_items ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.campaign_shop_sales ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "DM manages shops" ON public.campaign_shops;
CREATE POLICY "DM manages shops" ON public.campaign_shops FOR ALL TO authenticated
  USING (public.is_campaign_dm(campaign_id)) WITH CHECK (public.is_campaign_dm(campaign_id));
DROP POLICY IF EXISTS "Players see open shops" ON public.campaign_shops;
CREATE POLICY "Players see open shops" ON public.campaign_shops FOR SELECT TO authenticated
  USING (is_open AND public.is_campaign_member(campaign_id));

CREATE OR REPLACE FUNCTION public.shop_item_fits(_campaign_id uuid, _shop_id uuid)
RETURNS boolean LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public AS $$
  SELECT EXISTS (SELECT 1 FROM public.campaign_shops s WHERE s.id = _shop_id AND s.campaign_id = _campaign_id);
$$;
REVOKE EXECUTE ON FUNCTION public.shop_item_fits(uuid, uuid) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.shop_item_fits(uuid, uuid) TO authenticated;

DROP POLICY IF EXISTS "DM manages shop items" ON public.campaign_shop_items;
CREATE POLICY "DM manages shop items" ON public.campaign_shop_items FOR ALL TO authenticated
  USING (public.is_campaign_dm(campaign_id))
  WITH CHECK (public.is_campaign_dm(campaign_id) AND public.shop_item_fits(campaign_id, shop_id));
DROP POLICY IF EXISTS "Players see open shop items" ON public.campaign_shop_items;
CREATE POLICY "Players see open shop items" ON public.campaign_shop_items FOR SELECT TO authenticated
  USING (public.is_campaign_member(campaign_id)
         AND EXISTS (SELECT 1 FROM public.campaign_shops s WHERE s.id = shop_id AND s.is_open));

DROP POLICY IF EXISTS "DM reads shop sales" ON public.campaign_shop_sales;
CREATE POLICY "DM reads shop sales" ON public.campaign_shop_sales FOR SELECT TO authenticated
  USING (public.is_campaign_dm(campaign_id) OR user_id = auth.uid());
DROP POLICY IF EXISTS "DM clears shop sales" ON public.campaign_shop_sales;
CREATE POLICY "DM clears shop sales" ON public.campaign_shop_sales FOR DELETE TO authenticated
  USING (public.is_campaign_dm(campaign_id));

-- Take _cost copper from a purse, keeping the biggest coins where it can and giving
-- change in gold, silver and copper. Returns NULL when the purse is short.
CREATE OR REPLACE FUNCTION public.purse_pay(_cp bigint, _sp bigint, _ep bigint, _gp bigint, _pp bigint, _cost bigint)
RETURNS bigint[] LANGUAGE plpgsql IMMUTABLE SET search_path = public AS $$
DECLARE
  have bigint[] := ARRAY[greatest(_pp,0), greatest(_gp,0), greatest(_ep,0), greatest(_sp,0), greatest(_cp,0)];
  worth bigint[] := ARRAY[1000, 100, 50, 10, 1];
  total bigint := 0; left_cp bigint; keep bigint[] := ARRAY[0,0,0,0,0]::bigint[]; i int;
BEGIN
  FOR i IN 1..5 LOOP total := total + have[i] * worth[i]; END LOOP;
  IF _cost < 0 OR total < _cost THEN RETURN NULL; END IF;
  left_cp := total - _cost;
  FOR i IN 1..5 LOOP
    keep[i] := least(have[i], left_cp / worth[i]);
    left_cp := left_cp - keep[i] * worth[i];
  END LOOP;
  -- What's left could not be made from the coins they had: give it as change.
  keep[2] := keep[2] + left_cp / 100; left_cp := left_cp % 100;
  keep[4] := keep[4] + left_cp / 10;  left_cp := left_cp % 10;
  keep[5] := keep[5] + left_cp;
  RETURN ARRAY[keep[5], keep[4], keep[3], keep[2], keep[1]]; -- cp, sp, ep, gp, pp
END $$;
GRANT EXECUTE ON FUNCTION public.purse_pay(bigint, bigint, bigint, bigint, bigint, bigint) TO authenticated;

CREATE OR REPLACE FUNCTION public.shop_buy(_item_id uuid, _character_id uuid, _quantity integer)
RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE
  me uuid := auth.uid();
  it public.campaign_shop_items%ROWTYPE;
  sh public.campaign_shops%ROWTYPE;
  cur public.currency%ROWTYPE;
  q integer := coalesce(_quantity, 1);
  cost bigint; paid bigint[]; char_name text; existing uuid;
BEGIN
  IF me IS NULL THEN RAISE EXCEPTION 'Sign in first' USING ERRCODE = '42501'; END IF;
  IF q < 1 OR q > 1000 THEN RAISE EXCEPTION 'Buy between 1 and 1000'; END IF;
  SELECT * INTO it FROM public.campaign_shop_items WHERE id = _item_id FOR UPDATE;
  IF NOT FOUND THEN RAISE EXCEPTION 'That item is gone'; END IF;
  SELECT * INTO sh FROM public.campaign_shops WHERE id = it.shop_id;
  IF NOT sh.is_open THEN RAISE EXCEPTION 'That shop is closed'; END IF;
  SELECT name INTO char_name FROM public.characters WHERE id = _character_id AND user_id = me;
  IF NOT FOUND OR NOT EXISTS (SELECT 1 FROM public.campaign_members m WHERE m.campaign_id = it.campaign_id AND m.character_id = _character_id AND m.player_user_id = me) THEN
    RAISE EXCEPTION 'Only your own character in this campaign can buy here' USING ERRCODE = '42501';
  END IF;
  IF it.stock IS NOT NULL AND it.stock < q THEN RAISE EXCEPTION 'Only % left', it.stock; END IF;
  cost := (it.price_cp * sh.price_pct * q + 99) / 100;

  INSERT INTO public.currency (character_id) VALUES (_character_id) ON CONFLICT (character_id) DO NOTHING;
  SELECT * INTO cur FROM public.currency WHERE character_id = _character_id FOR UPDATE;
  paid := public.purse_pay(coalesce(cur.cp,0), coalesce(cur.sp,0), coalesce(cur.ep,0), coalesce(cur.gp,0), coalesce(cur.pp,0), cost);
  IF paid IS NULL THEN RAISE EXCEPTION 'Not enough coins'; END IF;
  UPDATE public.currency SET cp = paid[1], sp = paid[2], ep = paid[3], gp = paid[4], pp = paid[5] WHERE character_id = _character_id;

  IF it.stock IS NOT NULL THEN UPDATE public.campaign_shop_items SET stock = stock - q WHERE id = it.id; END IF;
  SELECT id INTO existing FROM public.equipment
    WHERE character_id = _character_id AND lower(btrim(coalesce(name, ''))) = lower(btrim(it.name)) AND NOT attuned LIMIT 1;
  IF existing IS NOT NULL THEN
    UPDATE public.equipment SET quantity = coalesce(quantity, 1) + q WHERE id = existing;
  ELSE
    INSERT INTO public.equipment (character_id, name, quantity, weight, rarity, emoji_icon)
      VALUES (_character_id, it.name, q, it.weight, it.rarity, it.emoji);
  END IF;
  INSERT INTO public.campaign_shop_sales (campaign_id, shop_id, user_id, character_id, character_name, kind, item_name, quantity, total_cp)
    VALUES (it.campaign_id, sh.id, me, _character_id, left(coalesce(nullif(char_name, ''), 'A player'), 120), 'buy', it.name, q, cost);
  RETURN jsonb_build_object('cost_cp', cost, 'coins', jsonb_build_object('cp', paid[1], 'sp', paid[2], 'ep', paid[3], 'gp', paid[4], 'pp', paid[5]));
END $$;
REVOKE EXECUTE ON FUNCTION public.shop_buy(uuid, uuid, integer) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.shop_buy(uuid, uuid, integer) TO authenticated;

-- Sell an item from your inventory to a shop that stocks the same thing (by name).
CREATE OR REPLACE FUNCTION public.shop_sell(_shop_id uuid, _equipment_id uuid, _quantity integer)
RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE
  me uuid := auth.uid();
  sh public.campaign_shops%ROWTYPE;
  eq public.equipment%ROWTYPE;
  it public.campaign_shop_items%ROWTYPE;
  q integer := coalesce(_quantity, 1);
  gain bigint; char_name text;
BEGIN
  IF me IS NULL THEN RAISE EXCEPTION 'Sign in first' USING ERRCODE = '42501'; END IF;
  SELECT * INTO sh FROM public.campaign_shops WHERE id = _shop_id;
  IF NOT FOUND OR NOT sh.is_open THEN RAISE EXCEPTION 'That shop is closed'; END IF;
  SELECT * INTO eq FROM public.equipment WHERE id = _equipment_id FOR UPDATE;
  IF NOT FOUND THEN RAISE EXCEPTION 'That item is gone'; END IF;
  SELECT name INTO char_name FROM public.characters WHERE id = eq.character_id AND user_id = me;
  IF NOT FOUND OR NOT EXISTS (SELECT 1 FROM public.campaign_members m WHERE m.campaign_id = sh.campaign_id AND m.character_id = eq.character_id AND m.player_user_id = me) THEN
    RAISE EXCEPTION 'Only your own character in this campaign can sell here' USING ERRCODE = '42501';
  END IF;
  IF eq.attuned THEN RAISE EXCEPTION 'End attunement before selling that'; END IF;
  IF q < 1 OR q > coalesce(eq.quantity, 1) THEN RAISE EXCEPTION 'You have % of those', coalesce(eq.quantity, 1); END IF;
  SELECT * INTO it FROM public.campaign_shop_items
    WHERE shop_id = sh.id AND lower(btrim(name)) = lower(btrim(coalesce(eq.name, ''))) ORDER BY price_cp DESC LIMIT 1 FOR UPDATE;
  IF NOT FOUND THEN RAISE EXCEPTION 'This shop does not buy that'; END IF;
  gain := (it.price_cp * sh.buy_back_pct * q) / 100;

  IF coalesce(eq.quantity, 1) > q THEN UPDATE public.equipment SET quantity = coalesce(quantity, 1) - q WHERE id = eq.id;
  ELSE DELETE FROM public.equipment WHERE id = eq.id; END IF;
  IF it.stock IS NOT NULL THEN UPDATE public.campaign_shop_items SET stock = least(100000, stock + q) WHERE id = it.id; END IF;
  INSERT INTO public.currency (character_id) VALUES (eq.character_id) ON CONFLICT (character_id) DO NOTHING;
  UPDATE public.currency SET gp = coalesce(gp,0) + gain / 100, sp = coalesce(sp,0) + (gain % 100) / 10, cp = coalesce(cp,0) + gain % 10
    WHERE character_id = eq.character_id;
  INSERT INTO public.campaign_shop_sales (campaign_id, shop_id, user_id, character_id, character_name, kind, item_name, quantity, total_cp)
    VALUES (sh.campaign_id, sh.id, me, eq.character_id, left(coalesce(nullif(char_name, ''), 'A player'), 120), 'sell', it.name, q, gain);
  RETURN jsonb_build_object('gain_cp', gain);
END $$;
REVOKE EXECUTE ON FUNCTION public.shop_sell(uuid, uuid, integer) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.shop_sell(uuid, uuid, integer) TO authenticated;

DO $$ BEGIN
  ALTER PUBLICATION supabase_realtime ADD TABLE public.campaign_shops, public.campaign_shop_items;
EXCEPTION WHEN duplicate_object OR undefined_object THEN NULL; END $$;

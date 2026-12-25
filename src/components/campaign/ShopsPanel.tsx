import { useCallback, useEffect, useMemo, useState } from "react";
import { supabase } from "@/lib/db";
import { friendlyError } from "@/lib/friendlyError";
import { isNotSetUp, NOT_SET_UP } from "@/lib/dbReady";
import { buyPrice, formatPrice, parsePrice, purseCp, sellPrice, SHOP_TEMPLATES } from "@/lib/shops";
import { formatCoins, type Coins } from "@/lib/loot";
import { useCampaignNames } from "./SessionScheduler";
import { CircleCheckIcon, PlusIcon, ReceiptIcon, ShoppingCartIcon, Trash2Icon, XIcon } from "lucide-react";
import { stripEmoji } from "@/lib/glyphs";

const db = supabase as any;

type Shop = { id: string; campaign_id: string; name: string; keeper: string | null; description: string | null; is_open: boolean; price_pct: number; buy_back_pct: number };
type ShopItem = { id: string; shop_id: string; name: string; price_cp: number; stock: number | null; weight: number; rarity: string; emoji: string | null; notes: string | null };
type Sale = { id: string; character_name: string; kind: "buy" | "sell"; item_name: string; quantity: number; total_cp: number; created_at: string };

function useShops(campaignIds: string[]) {
  const [shops, setShops] = useState<Shop[]>([]);
  const [items, setItems] = useState<ShopItem[]>([]);
  const [notReady, setNotReady] = useState(false);
  const [error, setError] = useState("");
  const key = campaignIds.join(",");
  const load = useCallback(async () => {
    if (!campaignIds.length) { setShops([]); setItems([]); return; }
    const [s, i] = await Promise.all([
      db.from("campaign_shops").select("*").in("campaign_id", campaignIds).order("created_at"),
      db.from("campaign_shop_items").select("*").in("campaign_id", campaignIds).order("name"),
    ]);
    if (isNotSetUp(s.error) || isNotSetUp(i.error)) { setNotReady(true); return; }
    if (s.error || i.error) { setError(friendlyError(s.error ?? i.error, "load the shops")); return; }
    setNotReady(false); setError("");
    setShops((s.data ?? []) as Shop[]);
    setItems(((i.data ?? []) as ShopItem[]).map((x) => ({ ...x, price_cp: Number(x.price_cp), weight: Number(x.weight) })));
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [key]);
  useEffect(() => { void load(); }, [load]);
  useEffect(() => {
    if (!campaignIds.length) return;
    const ch = supabase.channel(`shops-${crypto.randomUUID()}`)
      .on("postgres_changes", { event: "*", schema: "public", table: "campaign_shops" }, () => void load())
      .on("postgres_changes", { event: "*", schema: "public", table: "campaign_shop_items" }, () => void load())
      .subscribe();
    return () => { void supabase.removeChannel(ch); };
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [key, load]);
  return { shops, items, notReady, error, setError, reload: load };
}

/** DM: make shops, stock them, open or close them, and see what players bought. */
export function DmShopsPanel({ campaignId }: { campaignId: string }) {
  const { shops, items, notReady, error, setError, reload } = useShops([campaignId]);
  const [sales, setSales] = useState<Sale[]>([]);
  const [editing, setEditing] = useState<Shop | "new" | null>(null);
  const loadSales = useCallback(async () => {
    const { data } = await db.from("campaign_shop_sales").select("id,character_name,kind,item_name,quantity,total_cp,created_at").eq("campaign_id", campaignId).order("created_at", { ascending: false }).limit(40);
    setSales((data ?? []) as Sale[]);
  }, [campaignId]);
  useEffect(() => { void loadSales(); }, [loadSales, items]);

  async function toggleOpen(shop: Shop) {
    const { error: e } = await db.from("campaign_shops").update({ is_open: !shop.is_open, updated_at: new Date().toISOString() }).eq("id", shop.id);
    if (e) setError(friendlyError(e, "change the shop")); else void reload();
  }
  async function removeShop(shop: Shop) {
    if (!window.confirm(`Delete “${shop.name}” and everything in it?`)) return;
    const { error: e } = await db.from("campaign_shops").delete().eq("id", shop.id);
    if (e) setError(friendlyError(e, "delete the shop")); else void reload();
  }

  if (notReady) return <section className="space-y-3"><h3 className="j-h text-xl"><ShoppingCartIcon aria-hidden="true" className="j-ico" /> Shops</h3><div className="j-card text-sm text-[var(--color-muted)]">{NOT_SET_UP}</div></section>;
  return <section className="space-y-4">
    <div className="flex flex-wrap items-center gap-3">
      <div className="flex-1 min-w-0"><h3 className="j-h text-xl"><ShoppingCartIcon aria-hidden="true" className="j-ico" /> Shops & Merchants</h3><p className="text-xs text-[var(--color-muted)]">Stock a shop and open it. Players buy with their own character's coins, and it goes straight into their inventory.</p></div>
      <button className="j-btn" onClick={() => setEditing("new")}><PlusIcon aria-hidden="true" className="j-ico" /> New shop</button>
    </div>
    {error && <div className="j-affliction text-sm" role="alert">{error}</div>}
    {shops.length === 0 ? <div className="j-card py-8 text-center text-sm italic text-[var(--color-muted)]">No shops yet. Make one from a ready-made list in one tap.</div> :
      shops.map((shop) => <DmShopCard key={shop.id} shop={shop} items={items.filter((i) => i.shop_id === shop.id)} onToggle={() => void toggleOpen(shop)} onEdit={() => setEditing(shop)} onDelete={() => void removeShop(shop)} onChanged={reload} onError={setError} />)}
    {sales.length > 0 && <details className="j-card"><summary className="cursor-pointer j-h text-sm"><ReceiptIcon aria-hidden="true" className="j-ico" /> What players bought and sold ({sales.length})</summary>
      <ul className="mt-2 space-y-1 text-xs">{sales.map((s) => <li key={s.id}><span className="text-[var(--color-muted)]">{new Date(s.created_at).toLocaleString(undefined, { day: "numeric", month: "short", hour: "numeric", minute: "2-digit" })}</span> · <b>{s.character_name}</b> {s.kind === "buy" ? "bought" : "sold"} {s.item_name} ×{s.quantity} for {formatPrice(Number(s.total_cp))}</li>)}</ul>
    </details>}
    {editing && <ShopEditor campaignId={campaignId} shop={editing === "new" ? null : editing} onClose={() => setEditing(null)} onSaved={() => { setEditing(null); void reload(); }} />}
  </section>;
}

function DmShopCard({ shop, items, onToggle, onEdit, onDelete, onChanged, onError }: { shop: Shop; items: ShopItem[]; onToggle: () => void; onEdit: () => void; onDelete: () => void; onChanged: () => void; onError: (m: string) => void }) {
  const [name, setName] = useState("");
  const [price, setPrice] = useState("");
  const [stock, setStock] = useState("");
  const priceCp = parsePrice(price);
  async function addItem() {
    if (!name.trim() || priceCp == null) return;
    const { error } = await db.from("campaign_shop_items").insert({ shop_id: shop.id, campaign_id: shop.campaign_id, name: name.trim().slice(0, 120), price_cp: priceCp, stock: stock.trim() === "" ? null : Math.min(100000, Math.max(0, Math.trunc(Number(stock) || 0))) });
    if (error) onError(friendlyError(error, "add that item")); else { setName(""); setPrice(""); setStock(""); onChanged(); }
  }
  async function setItemStock(item: ShopItem, value: number | null) {
    const { error } = await db.from("campaign_shop_items").update({ stock: value }).eq("id", item.id);
    if (error) onError(friendlyError(error, "change the stock")); else onChanged();
  }
  async function removeItem(item: ShopItem) {
    const { error } = await db.from("campaign_shop_items").delete().eq("id", item.id);
    if (error) onError(friendlyError(error, "remove that item")); else onChanged();
  }
  return <article className="j-card space-y-2">
    <div className="flex flex-wrap items-center gap-2">
      <div className="flex-1 min-w-0"><div className="j-h text-lg break-words">{shop.name}</div><div className="text-xs text-[var(--color-muted)]">{shop.keeper ? `${shop.keeper} · ` : ""}prices {shop.price_pct}% · buys back at {shop.buy_back_pct}% · {shop.is_open ? "Open to players" : "Closed"}</div></div>
      <button className={`j-btn !py-1 ${shop.is_open ? "j-btn-ghost" : ""}`} onClick={onToggle}>{shop.is_open ? "Close shop" : "Open to players"}</button>
      <button className="j-btn j-btn-ghost !py-1" onClick={onEdit}>Edit</button>
      <button className="j-btn j-btn-ghost !py-1 j-icon-btn" onClick={onDelete} aria-label={`Delete ${shop.name}`}><Trash2Icon aria-hidden="true" className="j-ico" /></button>
    </div>
    {shop.description && <p className="text-sm whitespace-pre-wrap">{shop.description}</p>}
    {items.length === 0 ? <div className="text-xs italic text-[var(--color-muted)]">Nothing for sale yet.</div> :
      <ul className="space-y-1 text-sm">{items.map((i) => <li key={i.id} className="flex flex-wrap items-center gap-2">
        <span className="flex-1 min-w-[8rem]">{i.emoji ? `${i.emoji} ` : ""}{i.name}</span>
        <span className="text-xs">{formatPrice(buyPrice(i.price_cp, shop.price_pct))}</span>
        <label className="text-xs text-[var(--color-muted)]">Stock <input className="j-input !w-16 !py-0.5 inline" inputMode="numeric" defaultValue={i.stock ?? ""} placeholder="∞" onBlur={(e) => { const v = e.target.value.trim(); const n = v === "" ? null : Math.min(100000, Math.max(0, Math.trunc(Number(v) || 0))); if (n !== i.stock) void setItemStock(i, n); }} aria-label={`Stock of ${i.name}`} /></label>
        <button className="j-btn j-btn-ghost !py-0.5 !px-2 j-icon-btn" onClick={() => void removeItem(i)} aria-label={`Remove ${i.name}`}><XIcon aria-hidden="true" className="j-ico" /></button>
      </li>)}</ul>}
    <div className="flex flex-wrap items-end gap-2 text-xs">
      <label className="flex-1 min-w-[8rem] text-[var(--color-muted)]">Item<input className="j-input mt-0.5 !py-1" value={name} maxLength={120} onChange={(e) => setName(e.target.value)} placeholder="Silvered dagger" /></label>
      <label className="text-[var(--color-muted)]">Price<input className="j-input mt-0.5 !py-1 !w-24" value={price} onChange={(e) => setPrice(e.target.value)} placeholder="15 gp" /></label>
      <label className="text-[var(--color-muted)]">Stock<input className="j-input mt-0.5 !py-1 !w-16" inputMode="numeric" value={stock} onChange={(e) => setStock(e.target.value.replace(/\D/g, "").slice(0, 6))} placeholder="∞" /></label>
      <button className="j-btn !py-1" disabled={!name.trim() || priceCp == null} onClick={() => void addItem()}><PlusIcon aria-hidden="true" className="j-ico" /> Add</button>
    </div>
    {price && priceCp == null && <div className="text-xs text-[var(--color-blood)]">Write the price like 15 gp, 3 sp or 2.5 gp.</div>}
  </article>;
}

function ShopEditor({ campaignId, shop, onClose, onSaved }: { campaignId: string; shop: Shop | null; onClose: () => void; onSaved: () => void }) {
  const [name, setName] = useState(shop?.name ?? "");
  const [keeper, setKeeper] = useState(shop?.keeper ?? "");
  const [description, setDescription] = useState(shop?.description ?? "");
  const [pricePct, setPricePct] = useState(String(shop?.price_pct ?? 100));
  const [buyBack, setBuyBack] = useState(String(shop?.buy_back_pct ?? 50));
  const [template, setTemplate] = useState(shop ? "" : "general");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  async function save() {
    if (!name.trim()) return;
    setBusy(true); setError("");
    const row = { name: name.trim().slice(0, 120), keeper: keeper.trim().slice(0, 120) || null, description: description.trim().slice(0, 2000) || null,
      price_pct: Math.min(1000, Math.max(10, Math.trunc(Number(pricePct) || 100))), buy_back_pct: Math.min(100, Math.max(0, Math.trunc(Number(buyBack) || 0))), updated_at: new Date().toISOString() };
    const res = shop ? await db.from("campaign_shops").update(row).eq("id", shop.id).select("id").single() : await db.from("campaign_shops").insert({ ...row, campaign_id: campaignId }).select("id").single();
    if (res.error) { setBusy(false); setError(friendlyError(res.error, "save the shop")); return; }
    const t = SHOP_TEMPLATES.find((x) => x.id === template);
    if (t && res.data?.id) {
      const { error: e } = await db.from("campaign_shop_items").insert(t.items.map((i) => ({ shop_id: res.data.id, campaign_id: campaignId, name: i.name, price_cp: i.price_cp, weight: i.weight ?? 0, emoji: i.emoji || null, rarity: i.rarity ?? "", stock: i.stock ?? null })));
      if (e) { setBusy(false); setError(friendlyError(e, "stock the shop")); return; }
    }
    setBusy(false); onSaved();
  }
  return <div className="fixed inset-0 z-[90] flex items-center justify-center bg-[rgba(8,5,2,.78)] p-3" role="dialog" aria-modal="true" aria-label="Shop">
    <div className="j-page w-full max-w-md max-h-[90vh] overflow-y-auto p-5 space-y-3">
      <div className="flex items-center"><h3 className="j-h text-xl flex-1">{shop ? "Edit shop" : "New shop"}</h3><button className="j-btn j-btn-ghost j-icon-btn" onClick={onClose} aria-label="Close"><XIcon aria-hidden="true" className="j-ico" /></button></div>
      <label className="block text-xs text-[var(--color-muted)]">Shop name<input className="j-input mt-1" value={name} maxLength={120} onChange={(e) => setName(e.target.value)} placeholder="The Gilded Anvil" autoFocus /></label>
      <label className="block text-xs text-[var(--color-muted)]">Shopkeeper (optional)<input className="j-input mt-1" value={keeper} maxLength={120} onChange={(e) => setKeeper(e.target.value)} /></label>
      <label className="block text-xs text-[var(--color-muted)]">What players see (optional)<textarea className="j-textarea mt-1" rows={2} maxLength={2000} value={description} onChange={(e) => setDescription(e.target.value)} /></label>
      <div className="grid grid-cols-2 gap-2">
        <label className="text-xs text-[var(--color-muted)]">Prices (% of normal)<input inputMode="numeric" className="j-input mt-1" value={pricePct} onChange={(e) => setPricePct(e.target.value.replace(/\D/g, "").slice(0, 4))} /></label>
        <label className="text-xs text-[var(--color-muted)]">Buys back at (%)<input inputMode="numeric" className="j-input mt-1" value={buyBack} onChange={(e) => setBuyBack(e.target.value.replace(/\D/g, "").slice(0, 3))} /></label>
      </div>
      {!shop && <label className="block text-xs text-[var(--color-muted)]">Start with<select className="j-input mt-1" value={template} onChange={(e) => setTemplate(e.target.value)}><option value="">An empty shop</option>{SHOP_TEMPLATES.map((t) => <option key={t.id} value={t.id}>{stripEmoji(t.label)} ({t.items.length} items)</option>)}</select></label>}
      <div className="text-xs text-[var(--color-muted)]">New shops start closed, so you can stock them before players see them.</div>
      {error && <div className="j-affliction text-sm" role="alert">{error}</div>}
      <div className="flex justify-end gap-2"><button className="j-btn j-btn-ghost" onClick={onClose}>Cancel</button><button className="j-btn" disabled={busy || !name.trim()} onClick={() => void save()}>{busy ? "Saving…" : "Save"}</button></div>
    </div>
  </div>;
}

type Equip = { id: string; name: string | null; quantity: number | null; attuned: boolean };

/** Players: open shops in their campaigns; buy with this character's coins, sell from its inventory. */
export function PlayerShopsPanel({ campaignIds, characterId, readOnly }: { campaignIds: string[]; characterId: string; readOnly?: boolean }) {
  const { shops, items, notReady, error, setError, reload } = useShops(campaignIds);
  const names = useCampaignNames(campaignIds);
  const [coins, setCoins] = useState<Coins | null>(null);
  const [gear, setGear] = useState<Equip[]>([]);
  const [msg, setMsg] = useState("");
  const [busy, setBusy] = useState("");
  const loadMine = useCallback(async () => {
    const [c, g] = await Promise.all([
      db.from("currency").select("cp,sp,ep,gp,pp").eq("character_id", characterId).maybeSingle(),
      db.from("equipment").select("id,name,quantity,attuned").eq("character_id", characterId),
    ]);
    const d = c.data;
    setCoins(d ? { cp: Number(d.cp) || 0, sp: Number(d.sp) || 0, ep: Number(d.ep) || 0, gp: Number(d.gp) || 0, pp: Number(d.pp) || 0 } : { cp: 0, sp: 0, ep: 0, gp: 0, pp: 0 });
    setGear((g.data ?? []) as Equip[]);
  }, [characterId]);
  useEffect(() => { void loadMine(); }, [loadMine]);
  const wallet = purseCp(coins);
  const open = shops.filter((s) => s.is_open);

  async function buy(item: ShopItem, shop: Shop, qty: number) {
    setBusy(item.id); setMsg(""); setError("");
    const { data, error: e } = await db.rpc("shop_buy", { _item_id: item.id, _character_id: characterId, _quantity: qty });
    setBusy("");
    if (e) { setError(friendlyError(e, "buy that")); return; }
    setMsg(`Bought ${item.name}${qty > 1 ? ` ×${qty}` : ""} for ${formatPrice(Number(data?.cost_cp ?? buyPrice(item.price_cp, shop.price_pct, qty)))}. It's in your inventory.`);
    void loadMine(); void reload();
  }
  async function sell(shop: Shop, eq: Equip) {
    setBusy(eq.id); setMsg(""); setError("");
    const { data, error: e } = await db.rpc("shop_sell", { _shop_id: shop.id, _equipment_id: eq.id, _quantity: 1 });
    setBusy("");
    if (e) { setError(friendlyError(e, "sell that")); return; }
    setMsg(`Sold ${eq.name} for ${formatPrice(Number(data?.gain_cp ?? 0))}.`);
    void loadMine(); void reload();
  }

  if (notReady) return <section className="space-y-3"><h3 className="j-h text-xl"><ShoppingCartIcon aria-hidden="true" className="j-ico" /> Shops</h3><div className="j-card text-sm text-[var(--color-muted)]">{NOT_SET_UP}</div></section>;
  return <section className="space-y-4">
    <div><h3 className="j-h text-xl"><ShoppingCartIcon aria-hidden="true" className="j-ico" /> Shops</h3><p className="text-xs text-[var(--color-muted)]">Shops your DM has opened. You pay from your own coins: <b className="j-glow-text">{coins ? formatCoins(coins) : "…"}</b></p></div>
    {msg && <div className="j-card text-sm" role="status"><CircleCheckIcon aria-hidden="true" className="j-ico" /> {msg}</div>}
    {error && <div className="j-affliction text-sm" role="alert">{error}</div>}
    {open.length === 0 ? <div className="j-card py-8 text-center text-sm italic text-[var(--color-muted)]">No shops are open right now.</div> :
      open.map((shop) => <PlayerShopCard key={shop.id} shop={shop} campaignName={campaignIds.length > 1 ? names[shop.campaign_id] : undefined} items={items.filter((i) => i.shop_id === shop.id)} wallet={wallet} gear={gear} busy={busy} readOnly={!!readOnly} onBuy={buy} onSell={sell} />)}
  </section>;
}

function PlayerShopCard({ shop, campaignName, items, wallet, gear, busy, readOnly, onBuy, onSell }: { shop: Shop; campaignName?: string; items: ShopItem[]; wallet: number; gear: Equip[]; busy: string; readOnly: boolean; onBuy: (i: ShopItem, s: Shop, q: number) => void; onSell: (s: Shop, e: Equip) => void }) {
  const [qty, setQty] = useState<Record<string, number>>({});
  const sellable = useMemo(() => {
    const byName = new Map(items.map((i) => [i.name.trim().toLowerCase(), i]));
    return gear.filter((g) => !g.attuned && g.name && byName.has(g.name.trim().toLowerCase())).map((g) => ({ g, item: byName.get(g.name!.trim().toLowerCase())! }));
  }, [items, gear]);
  return <article className="j-card space-y-2">
    <div><div className="j-h text-lg">{shop.name}</div><div className="text-xs text-[var(--color-muted)]">{campaignName ? `${campaignName} · ` : ""}{shop.keeper ?? ""}</div></div>
    {shop.description && <p className="text-sm whitespace-pre-wrap" style={{ fontFamily: "var(--font-fell)" }}>{shop.description}</p>}
    <ul className="space-y-1 text-sm">{items.map((i) => {
      const q = qty[i.id] ?? 1;
      const cost = buyPrice(i.price_cp, shop.price_pct, q);
      const soldOut = i.stock != null && i.stock <= 0;
      return <li key={i.id} className="flex flex-wrap items-center gap-2">
        <span className="flex-1 min-w-[8rem]">{i.emoji ? `${i.emoji} ` : ""}{i.name}{i.stock != null && <span className="text-xs text-[var(--color-muted)]"> · {soldOut ? "sold out" : `${i.stock} left`}</span>}</span>
        <span className="text-xs">{formatPrice(buyPrice(i.price_cp, shop.price_pct))}</span>
        {!readOnly && <>
          <input className="j-input !w-14 !py-0.5" inputMode="numeric" value={q} aria-label={`How many ${i.name}`} onChange={(e) => setQty((x) => ({ ...x, [i.id]: Math.max(1, Math.min(i.stock ?? 1000, Math.trunc(Number(e.target.value.replace(/\D/g, "")) || 1))) }))} />
          <button className="j-btn !py-0.5 !px-3" disabled={soldOut || cost > wallet || busy === i.id} title={cost > wallet ? "Not enough coins" : undefined} onClick={() => onBuy(i, shop, q)}>{busy === i.id ? "…" : "Buy"}</button>
        </>}
      </li>;
    })}</ul>
    {!readOnly && shop.buy_back_pct > 0 && sellable.length > 0 && <details className="text-sm"><summary className="cursor-pointer text-xs text-[var(--color-muted)]">Sell to {shop.name} ({sellable.length})</summary>
      <ul className="mt-1 space-y-1">{sellable.map(({ g, item }) => <li key={g.id} className="flex items-center gap-2">
        <span className="flex-1">{g.name} <span className="text-xs text-[var(--color-muted)]">you have {g.quantity ?? 1}</span></span>
        <span className="text-xs">{formatPrice(sellPrice(item.price_cp, shop.buy_back_pct))} each</span>
        <button className="j-btn j-btn-ghost !py-0.5 !px-3" disabled={busy === g.id} onClick={() => { if (window.confirm(`Sell one ${g.name}?`)) onSell(shop, g); }}>Sell 1</button>
      </li>)}</ul>
    </details>}
  </article>;
}

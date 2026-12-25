import { useEffect, useState } from "react";
import { supabase } from "@/lib/db";
import type { Character } from "@/lib/types";
import { GOOGLE_FONTS_URL, ensureFonts, type CustomTheme } from "@/lib/themes";
import { THEMES, fontPair, useTheme, type ThemeId } from "../ThemeProvider";
import { CustomThemeBuilder } from "../CustomThemeBuilder";
import { CampaignsPanel } from "../CampaignsPanel";
import { CampaignBadge } from "../CampaignBadge";
import { PlayerNotificationsList } from "../PlayerNotifications";
import { ExportPdfModal } from "../pdf/ExportPdfModal";
import { notifyDmChanged } from "@/lib/dmAccess";
import { backupFileName } from "@/lib/characterBackup";
import { downloadJson, exportCharacter } from "@/lib/characterBackupIo";
import { allowForGuest } from "@/lib/guest";
import { TEXT_SIZES, applyTextSize, readTextSize, type TextSize } from "@/lib/a11y";
import { replayTours } from "@/lib/tour";
import { TURN_STYLES, currentTurnStyle, readTurnStyle, saveTurnStyle, type TurnStyle } from "@/lib/pageTurn";
import { MENU_PAGES, type MenuPageId } from "@/lib/menuPages";
import { saveNavLayout, useNavLayout } from "@/lib/navLayout";
import { LearnToPlay } from "../learn/LearnToPlay";
import { ArrowLeftIcon, CircleHelpIcon, XIcon } from "lucide-react";
import { Glyph, GlyphLabel } from "@/components/ui/Glyph";

const db = supabase as any;

type Common = {
  userId: string;
  characters: Character[];
  activeCharacterId: string;
};

/** One menu page, laid out like any other journal page, with its own title. */
export function MenuPage({
  page,
  onBack,
  readOnly,
  onToggleReadOnly,
  highlightGm,
  ...common
}: Common & {
  page: MenuPageId;
  onBack: () => void;
  readOnly: boolean;
  onToggleReadOnly: () => void;
  highlightGm?: boolean;
}) {
  const info = MENU_PAGES.find((p) => p.id === page)!;
  return (
    <div>
      <div className="flex items-center gap-3 mb-6 flex-wrap">
        <button className="j-btn j-btn-ghost !py-1 !px-3 text-sm" onClick={onBack}><ArrowLeftIcon aria-hidden="true" className="j-ico" /> Back to journal</button>
        <h1 className="j-h text-2xl md:text-3xl j-glow-text flex-1 min-w-0">
          <span aria-hidden="true"><Glyph g={info.icon} /> </span>{info.title}
        </h1>
      </div>
      {page === "campaigns" && <CampaignsPage {...common} />}
      {page === "notifications" && <PlayerNotificationsList userId={common.userId} />}
      {page === "themes" && <ThemesPage {...common} />}
      {page === "settings" && (
        <SettingsPage userId={common.userId} readOnly={readOnly} onToggleReadOnly={onToggleReadOnly} highlightGm={highlightGm} />
      )}
      {page === "export" && <ExportPage {...common} />}
      {page === "learn" && <LearnToPlay />}
    </div>
  );
}

function Label({ children, id }: { children: React.ReactNode; id?: string }) {
  return <div className="text-[10px] uppercase tracking-widest text-[var(--color-muted)] mb-2" id={id}>{children}</div>;
}

function CampaignsPage({ userId, characters, activeCharacterId }: Common) {
  const active = characters.find((c) => c.id === activeCharacterId);
  return (
    <div className="space-y-4 max-w-2xl">
      {active?.character_type === "player" && <CampaignBadge userId={userId} characterId={active.id} />}
      <CampaignsPanel userId={userId} characters={characters} activeCharacterId={activeCharacterId} />
    </div>
  );
}

type LibraryTheme = { id: string; name: string; theme: CustomTheme };

function ThemesPage({ userId, characters, activeCharacterId }: Common) {
  // The previews show every font pair, so load them all here.
  useEffect(() => ensureFonts(GOOGLE_FONTS_URL), []);
  const { theme, saveTheme } = useTheme();
  const [showBuilder, setShowBuilder] = useState(false);
  const [library, setLibrary] = useState<LibraryTheme[]>([]);
  const [copyTargetOpen, setCopyTargetOpen] = useState(false);
  const [copied, setCopied] = useState<string | null>(null);

  useEffect(() => {
    db.from("user_custom_themes").select("id,name,theme").eq("user_id", userId).order("created_at", { ascending: false })
      .then(({ data }: { data: LibraryTheme[] | null }) => setLibrary(data ?? []));
  }, [userId, showBuilder]);

  async function deleteFromLibrary(id: string) {
    await db.from("user_custom_themes").delete().eq("id", id);
    setLibrary((l) => l.filter((x) => x.id !== id));
  }

  async function copyThemeTo(target: Character) {
    const active = characters.find((c) => c.id === activeCharacterId);
    if (!active) return;
    await db.from("characters").update({
      theme: active.theme ?? "ember",
      custom_theme: active.custom_theme ?? null,
    }).eq("id", target.id);
    setCopyTargetOpen(false);
    setCopied(target.name || "Unnamed");
  }

  const otherChars = characters.filter((c) => c.id !== activeCharacterId);

  return (
    <div className="space-y-6">
      <section>
        <Label>Journal theme (this character)</Label>
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3">
          {THEMES.map((t) => {
            const pair = fontPair(t.fontPairId);
            const selected = theme === t.id;
            return (
              <button
                key={t.id}
                onClick={() => saveTheme({ theme: t.id as ThemeId, custom_theme: null })}
                aria-pressed={selected}
                className={`j-card text-left transition ${selected ? "ring-2 ring-[var(--color-ember)]" : "opacity-90 hover:opacity-100"}`}
              >
                <div className="flex gap-1 mb-2">
                  {t.swatches.map((c) => (
                    <span key={c} className="w-5 h-5 rounded-full border border-black/40" style={{ background: c }} />
                  ))}
                </div>
                <div className="j-glow-text text-sm" style={{ fontFamily: `"${pair.heading}", serif` }}>{t.name}</div>
                <div className="text-xs text-[var(--color-muted)] italic" style={{ fontFamily: `"${pair.body}", serif` }}>{t.description}</div>
                <div className="text-[10px] text-[var(--color-muted)] mt-1"><GlyphLabel text={pair.label} /></div>
              </button>
            );
          })}
        </div>
      </section>

      <section>
        <button
          className={`j-btn w-full sm:w-auto ${theme === "custom" ? "" : "j-btn-ghost"}`}
          onClick={() => setShowBuilder((s) => !s)}
        >
          {showBuilder ? "Hide" : "Create"} Custom Theme
        </button>
        {showBuilder && <div className="mt-3"><CustomThemeBuilder userId={userId} onClose={() => setShowBuilder(false)} /></div>}
      </section>

      {library.length > 0 && (
        <section>
          <Label>My custom themes</Label>
          <div className="grid grid-cols-1 md:grid-cols-2 gap-2">
            {library.map((t) => {
              const pair = fontPair(t.theme.fontPairId);
              return (
                <div key={t.id} className="j-card flex items-center gap-2">
                  <div className="flex gap-1">
                    {[t.theme.colors.coal, t.theme.colors.ember, t.theme.colors.flame, t.theme.colors.ink]
                      .filter(Boolean).map((c, i) => (
                        <span key={i} className="w-4 h-4 rounded-full border border-black/40" style={{ background: c }} />
                      ))}
                  </div>
                  <div className="flex-1 min-w-0">
                    <div className="text-sm truncate" style={{ fontFamily: `"${pair.heading}", serif` }}>{t.name}</div>
                    <div className="text-[10px] text-[var(--color-muted)] truncate"><GlyphLabel text={pair.label} /></div>
                  </div>
                  <button className="j-btn j-btn-ghost !py-1 !px-2 text-xs" onClick={() => saveTheme({ theme: "custom", custom_theme: t.theme })}>Apply</button>
                  <button className="j-btn j-btn-ghost !py-1 !px-2 text-xs j-icon-btn" onClick={() => deleteFromLibrary(t.id)} aria-label={`Delete theme ${t.name}`} title="Delete theme"><XIcon aria-hidden="true" className="j-ico" /></button>
                </div>
              );
            })}
          </div>
        </section>
      )}

      {otherChars.length > 0 && (
        <section>
          <button className="j-btn j-btn-ghost w-full sm:w-auto" onClick={() => setCopyTargetOpen((o) => !o)} aria-expanded={copyTargetOpen}>
            Copy this theme to another character…
          </button>
          {copied && <p className="text-xs text-[var(--color-muted)] mt-2" role="status">Theme copied to {copied}.</p>}
          {copyTargetOpen && (
            <div className="j-card mt-2 space-y-1 max-w-md">
              {otherChars.map((c) => (
                <button
                  key={c.id}
                  onClick={() => copyThemeTo(c)}
                  className="w-full text-left px-2 py-1 rounded hover:bg-[rgba(255,106,0,0.1)]"
                >
                  <span className="text-[10px] uppercase tracking-widest text-[var(--color-muted)]">{c.character_type === "npc" ? "NPC" : "PC"}</span>{" "}
                  <span className="j-glow-text">{c.name || "Unnamed"}</span>
                  <span className="text-xs text-[var(--color-muted)]"> — {c.class_level || "—"}</span>
                </button>
              ))}
            </div>
          )}
        </section>
      )}
    </div>
  );
}

function SettingsPage({
  userId,
  readOnly,
  onToggleReadOnly,
  highlightGm,
}: {
  userId: string;
  readOnly: boolean;
  onToggleReadOnly: () => void;
  highlightGm?: boolean;
}) {
  const [isGm, setIsGm] = useState(false);
  const [textSize, setTextSize] = useState<TextSize>(() => readTextSize());
  const [turnStyle, setTurnStyle] = useState<TurnStyle>(() => readTurnStyle() ?? currentTurnStyle());
  const navLayout = useNavLayout();
  const reducedMotion = typeof window !== "undefined" && !!window.matchMedia?.("(prefers-reduced-motion: reduce)").matches;

  useEffect(() => {
    db.from("user_preferences").select("is_gm").eq("user_id", userId).maybeSingle()
      .then(({ data }: { data: { is_gm?: boolean } | null }) => setIsGm(!!data?.is_gm));
  }, [userId]);

  async function toggleGm() {
    const next = !isGm;
    setIsGm(next);
    await db.from("user_preferences").upsert({ user_id: userId, is_gm: next }, { onConflict: "user_id" });
    notifyDmChanged();
  }

  return (
    <div className="space-y-7 max-w-2xl">
      <section>
        <Label>Reading or editing</Label>
        <div className="j-card flex items-center justify-between gap-3">
          <div className="text-sm">
            {readOnly ? "Reading mode: pages can't be changed by accident, and arrows turn the pages." : "Editing mode: you can write on every page."}
          </div>
          <button className="j-btn shrink-0" onClick={onToggleReadOnly}>{readOnly ? "Switch to Editing" : "Switch to Reading"}</button>
        </div>
      </section>

      <section>
        <Label id="text-size-label">Text size (this device)</Label>
        <div className="grid grid-cols-3 gap-2" role="radiogroup" aria-labelledby="text-size-label">
          {TEXT_SIZES.map((t) => (
            <button
              key={t.id}
              role="radio"
              aria-checked={textSize === t.id}
              className={`j-btn ${textSize === t.id ? "" : "j-btn-ghost"}`}
              style={{ fontSize: `${t.scale}rem` }}
              onClick={() => { setTextSize(t.id); applyTextSize(t.id); }}
            >
              <GlyphLabel text={t.label} />
            </button>
          ))}
        </div>
      </section>

      <section>
        <Label id="page-turn-label">Page turn (this device)</Label>
        <div className="grid grid-cols-3 gap-2" role="radiogroup" aria-labelledby="page-turn-label">
          {TURN_STYLES.map((t) => (
            <button
              key={t.id}
              role="radio"
              aria-checked={turnStyle === t.id}
              title={t.hint}
              className={`j-btn ${turnStyle === t.id ? "" : "j-btn-ghost"}`}
              onClick={() => { setTurnStyle(t.id); saveTurnStyle(t.id); }}
            >
              <GlyphLabel text={t.label} />
            </button>
          ))}
        </div>
        <p className="text-xs text-[var(--color-muted)] mt-2">
          {TURN_STYLES.find((t) => t.id === turnStyle)?.hint}
          {reducedMotion && turnStyle === "book" && " Your device asks for less motion, so a gentle fade plays instead."}
        </p>
      </section>

      <section className="hidden md:block">
        <Label id="nav-layout-label">Page list (this device)</Label>
        <div className="grid grid-cols-2 gap-2" role="radiogroup" aria-labelledby="nav-layout-label">
          {([["side", "⬅️ Sidebar on the left"], ["top", "⬆️ Tabs on top"]] as const).map(([id, label]) => (
            <button
              key={id}
              role="radio"
              aria-checked={navLayout === id}
              className={`j-btn ${navLayout === id ? "" : "j-btn-ghost"}`}
              onClick={() => saveNavLayout(id)}
            >
              <GlyphLabel text={label} />
            </button>
          ))}
        </div>
        <p className="text-xs text-[var(--color-muted)] mt-2">On tablets and laptops. Phones always show the tabs on top.</p>
      </section>

      <section>
        <Label>Game Master</Label>
        <div className={`j-card flex items-center justify-between gap-3 ${highlightGm ? "ring-2 ring-[var(--color-ember)]" : ""}`}>
          <div>
            <div className="j-glow-text" style={{ fontFamily: "var(--font-uncial)" }}>Game Master mode</div>
            <div className="text-xs text-[var(--color-muted)] italic">
              Opens the Dungeon Master Dashboard and shows the Player | Dungeon Master switch in the top bar.
            </div>
          </div>
          <button onClick={toggleGm} role="switch" aria-checked={isGm} aria-label="Game Master mode" className={`j-btn shrink-0 ${isGm ? "" : "j-btn-ghost"}`}>{isGm ? "On" : "Off"}</button>
        </div>
      </section>

      <section>
        <Label>Help</Label>
        <button className="j-btn j-btn-ghost" onClick={replayTours}><CircleHelpIcon aria-hidden="true" className="j-ico" /> Show the quick tour again</button>
      </section>
    </div>
  );
}

function ExportPage({ characters, activeCharacterId }: Common) {
  const activeChar = characters.find((c) => c.id === activeCharacterId) ?? null;
  const [exporting, setExporting] = useState(false);
  const [err, setErr] = useState<string | null>(null);
  const [backingUp, setBackingUp] = useState(false);
  const [backupMsg, setBackupMsg] = useState<string | null>(null);

  async function downloadBackup() {
    if (!activeChar) return;
    if (!allowForGuest("export")) return;
    setBackingUp(true);
    setBackupMsg(null);
    setErr(null);
    try {
      const backup = await exportCharacter(activeChar.id);
      downloadJson(backupFileName(activeChar.name), backup);
      setBackupMsg("Backup downloaded. Keep the file somewhere safe; you can restore it from \"New character\".");
    } catch (e) {
      setErr(e instanceof Error ? e.message : "The backup couldn't be made. Check your connection and try again.");
    } finally {
      setBackingUp(false);
    }
  }

  return (
    <div className="grid gap-4 md:grid-cols-2 max-w-3xl">
      <div className="j-card">
        <div className="j-h text-lg mb-1">Character sheet (PDF)</div>
        <p className="text-xs italic text-[var(--color-muted)] mb-3">Four themed pages: Cover, Portrait, Stats, and Chronicle.</p>
        <button className="j-btn w-full" disabled={!activeChar} onClick={() => { if (allowForGuest("export")) setExporting(true); }}>Export PDF</button>
        {exporting && activeChar && <ExportPdfModal character={activeChar} onClose={() => setExporting(false)} />}
      </div>
      <div className="j-card">
        <div className="j-h text-lg mb-1">Backup file (.json)</div>
        <p className="text-xs italic text-[var(--color-muted)] mb-3">
          A copy of this character's sheet, spells, gear, sessions and notes. Portraits and campaign links aren't included.
        </p>
        <button className="j-btn j-btn-ghost j-tap w-full" disabled={!activeChar || backingUp} onClick={downloadBackup}>
          {backingUp ? "Making backup…" : "Download Backup"}
        </button>
        {backupMsg && <p className="text-xs text-[var(--color-muted)] mt-2" role="status">{backupMsg}</p>}
        {err && <p className="text-xs text-[var(--color-blood)] mt-2">{err}</p>}
      </div>
    </div>
  );
}

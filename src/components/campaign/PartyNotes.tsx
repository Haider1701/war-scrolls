import { useCallback, useEffect, useState } from "react";
import { supabase } from "@/lib/db";
import { isMissingTable } from "./WhisperThread";
import { NotebookPenIcon, PinIcon, PlusIcon, XIcon } from "lucide-react";

const db = supabase as any;

type Note = {
  id: string;
  author_id: string;
  author_name: string;
  title: string;
  body: string;
  pinned: boolean;
  updated_by_name: string;
  updated_at: string;
};

/**
 * Shared party notes: anyone in the campaign (players and DM) can write and edit them,
 * the author or the DM can delete. The database stamps who wrote and who last changed each note.
 */
export function PartyNotes({
  campaignId,
  userId,
  isDm,
}: {
  campaignId: string;
  userId: string;
  isDm: boolean;
}) {
  const [notes, setNotes] = useState<Note[]>([]);
  const [missing, setMissing] = useState(false);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [editing, setEditing] = useState<Note | "new" | null>(null);
  const [title, setTitle] = useState("");
  const [body, setBody] = useState("");
  const [query, setQuery] = useState("");

  const load = useCallback(async () => {
    const { data, error: err } = await db
      .from("campaign_party_notes")
      .select("*")
      .eq("campaign_id", campaignId)
      .order("pinned", { ascending: false })
      .order("updated_at", { ascending: false });
    if (err) {
      if (isMissingTable(err)) setMissing(true);
      else setError("Couldn't open the party notes.");
    } else setNotes(data ?? []);
    setLoading(false);
  }, [campaignId]);
  useEffect(() => {
    setLoading(true);
    void load();
  }, [load]);
  useEffect(() => {
    const ch = supabase
      .channel(`party-notes-${campaignId}-${crypto.randomUUID()}`)
      .on(
        "postgres_changes",
        {
          event: "*",
          schema: "public",
          table: "campaign_party_notes",
          filter: `campaign_id=eq.${campaignId}`,
        },
        () => void load(),
      )
      .subscribe();
    return () => {
      void supabase.removeChannel(ch);
    };
  }, [campaignId, load]);

  if (missing)
    return (
      <div className="j-card text-sm italic text-[var(--color-muted)]">
        Party notes appear once the app's database update is applied.
      </div>
    );

  function open(n: Note | "new") {
    setEditing(n);
    setTitle(n === "new" ? "" : n.title);
    setBody(n === "new" ? "" : n.body);
  }

  async function save(e: React.FormEvent) {
    e.preventDefault();
    if (!title.trim() || !editing) return;
    setError(null);
    const row = { title: title.trim().slice(0, 120), body: body.slice(0, 4000) };
    const { error: err } =
      editing === "new"
        ? await db
            .from("campaign_party_notes")
            .insert({ ...row, campaign_id: campaignId, author_id: userId })
        : await db.from("campaign_party_notes").update(row).eq("id", editing.id);
    if (err) {
      setError(
        /200/.test(err.message ?? "")
          ? "This campaign has 200 notes, the most it can hold. Delete an old one first."
          : "That note didn't save. Try again.",
      );
      return;
    }
    setEditing(null);
    await load();
  }

  async function act(p: PromiseLike<{ error: any }>) {
    setError(null);
    const { error: err } = await p;
    if (err) setError("That didn't work. Try again.");
    await load();
  }

  const q = query.trim().toLowerCase();
  const shown = q ? notes.filter((n) => `${n.title} ${n.body}`.toLowerCase().includes(q)) : notes;

  return (
    <section className="space-y-3" aria-label="Party notes">
      <div className="flex items-center gap-2 flex-wrap">
        <h3 className="j-h text-xl flex-1"><NotebookPenIcon aria-hidden="true" className="j-ico" /> Party Notes</h3>
        <input
          className="j-input j-tap w-40"
          placeholder="Search notes"
          value={query}
          onChange={(e) => setQuery(e.target.value)}
          aria-label="Search notes"
        />
        <button type="button" className="j-tap j-btn" onClick={() => open("new")}>
          <PlusIcon aria-hidden="true" className="j-ico" /> New note
        </button>
      </div>
      <p className="text-xs text-[var(--color-muted)]">
        Everyone in the campaign can read and edit these: clues, names, plans, who owes whom.
      </p>
      {error && (
        <p role="alert" className="text-sm text-[var(--color-blood)]">
          {error}
        </p>
      )}
      {editing && (
        <form className="j-card space-y-2" onSubmit={save}>
          <input aria-label="Title"
            className="j-input w-full j-tap"
            placeholder="Title"
            maxLength={120}
            value={title}
            onChange={(e) => setTitle(e.target.value)}
            autoFocus
          />
          <textarea aria-label="What the party should remember"
            className="j-input w-full"
            rows={6}
            placeholder="What the party should remember"
            maxLength={4000}
            value={body}
            onChange={(e) => setBody(e.target.value)}
          />
          <div className="flex justify-end gap-2">
            <button type="button" className="j-tap j-btn-ghost" onClick={() => setEditing(null)}>
              Cancel
            </button>
            <button type="submit" className="j-tap j-btn" disabled={!title.trim()}>
              Save note
            </button>
          </div>
        </form>
      )}
      {loading ? (
        <div className="py-6 text-center text-[var(--color-muted)]">
          <span className="j-spinner" />
        </div>
      ) : shown.length === 0 ? (
        <div className="j-card py-8 text-center text-sm italic text-[var(--color-muted)]">
          {q ? "No notes match." : "No party notes yet. Start one for the group."}
        </div>
      ) : (
        shown.map((n) => (
          <article key={n.id} className="j-card space-y-1">
            <div className="flex items-start gap-2">
              <h4 className="j-h flex-1">
                {n.pinned ? <><PinIcon aria-hidden="true" className="j-ico" /> </> : ""}
                {n.title}
              </h4>
              <button
                type="button"
                className="j-tap j-btn-ghost !py-1 text-xs"
                onClick={() =>
                  act(db.from("campaign_party_notes").update({ pinned: !n.pinned }).eq("id", n.id))
                }
              >
                {n.pinned ? "Unpin" : "Pin"}
              </button>
              <button
                type="button"
                className="j-tap j-btn-ghost !py-1 text-xs"
                onClick={() => open(n)}
              >
                Edit
              </button>
              {(isDm || n.author_id === userId) && (
                <button
                  type="button"
                  className="j-tap j-btn-ghost !py-1 text-xs j-icon-btn"
                  aria-label={`Delete ${n.title}`}
                  onClick={() => {
                    if (window.confirm(`Delete "${n.title}" for everyone?`))
                      void act(db.from("campaign_party_notes").delete().eq("id", n.id));
                  }}
                >
                  <XIcon aria-hidden="true" className="j-ico" />
                </button>
              )}
            </div>
            {n.body && <p className="text-sm whitespace-pre-wrap">{n.body}</p>}
            <div className="text-[10px] text-[var(--color-muted)]">
              By {n.author_name || "someone"}
              {n.updated_by_name && n.updated_by_name !== n.author_name
                ? ` · last changed by ${n.updated_by_name}`
                : ""}{" "}
              · {new Date(n.updated_at).toLocaleString()}
            </div>
          </article>
        ))
      )}
    </section>
  );
}

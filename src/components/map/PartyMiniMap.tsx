import { useCallback, useEffect, useState } from "react";
import { supabase } from "@/lib/db";
import type { CampaignMap } from "@/lib/mapTypes";
import { resolveMapUrl } from "@/lib/mapApi";
import {
  minimapView, movedAgo, partySpot, readMinimapOpen, writeMinimapOpen, type MiniZoom,
} from "@/lib/partyMap";
import { CompassIcon, MapPinIcon, XIcon } from "lucide-react";

const db = supabase as any;

/** The map the DM is sharing with this player's campaigns (newest first), kept live. */
export function useActivePartyMap(campaignIds: string[]) {
  const key = campaignIds.join(",");
  const [map, setMap] = useState<CampaignMap | null>(null);
  const [url, setUrl] = useState("");

  const load = useCallback(async () => {
    const ids = key ? key.split(",") : [];
    if (ids.length === 0) { setMap(null); return; }
    const { data } = await db
      .from("campaign_maps").select("*").in("campaign_id", ids).eq("is_active", true)
      .order("created_at", { ascending: false }).limit(1);
    setMap((data?.[0] as CampaignMap) ?? null);
  }, [key]);

  useEffect(() => { load(); }, [load]);

  useEffect(() => {
    if (!key) return;
    const ch = supabase
      .channel("party-minimap-" + key + "-" + crypto.randomUUID())
      .on("postgres_changes", { event: "*", schema: "public", table: "campaign_maps" }, () => load())
      .subscribe();
    return () => { supabase.removeChannel(ch); };
  }, [key, load]);

  useEffect(() => {
    if (!map) { setUrl(""); return; }
    let alive = true;
    resolveMapUrl(map).then((u) => { if (alive) setUrl(u); });
    return () => { alive = false; };
  }, [map?.id, map?.storage_path]);

  return { map, url, reload: load };
}

const BOX_W = 232;
const BOX_H = 150;

/** A small map image with the party marker, zoomed on the party's region or showing the whole map. */
export function MiniMapView({ map, url, zoom, onOpen }: {
  map: CampaignMap;
  url: string;
  zoom: MiniZoom;
  onOpen?: () => void;
}) {
  const [natural, setNatural] = useState({ w: map.width_px, h: map.height_px });
  useEffect(() => { setNatural({ w: map.width_px, h: map.height_px }); }, [map.id, map.width_px, map.height_px]);
  const spot = partySpot(map);
  const v = minimapView({ boxW: BOX_W, boxH: BOX_H, imageW: natural.w, imageH: natural.h, spot, zoom });
  const label = spot?.label ? `The party is at ${spot.label}. Open the full map.` : "Open the full map";

  return (
    <button type="button" className="j-minimap-box" onClick={onOpen} aria-label={label} title="Open the full map">
      {url && (
        <img
          src={url}
          alt=""
          draggable={false}
          style={{ width: v.imgW, height: v.imgH, left: v.left, top: v.top }}
          onLoad={(e) => {
            const img = e.currentTarget;
            if (!natural.w || !natural.h) setNatural({ w: img.naturalWidth, h: img.naturalHeight });
          }}
        />
      )}
      {spot && v.markerX !== null && v.markerY !== null && (
        <span className="j-party-token is-small" style={{ left: v.markerX, top: v.markerY, transform: "translate(-50%, -50%)" }} aria-hidden>
          <span className="j-party-ring" />
          <span className="j-party-dot"><CompassIcon aria-hidden="true" className="j-ico" /></span>
        </span>
      )}
    </button>
  );
}

/**
 * Corner minimap for players: where the party is on the DM's map, like a game minimap.
 * Tap it to open the full Map tab. It folds into a small round button.
 */
export function PartyMiniMapDock({ campaignIds, hidden, onOpenMap }: {
  campaignIds: string[];
  hidden?: boolean;
  onOpenMap: () => void;
}) {
  const { map, url } = useActivePartyMap(campaignIds);
  const [open, setOpen] = useState(() =>
    readMinimapOpen(typeof window !== "undefined" ? window.matchMedia?.("(min-width: 768px)")?.matches ?? true : true),
  );
  const [zoom, setZoom] = useState<MiniZoom>("region");
  const [, tick] = useState(0);
  useEffect(() => {
    const t = window.setInterval(() => tick((n) => n + 1), 60000);
    return () => window.clearInterval(t);
  }, []);

  if (hidden || !map) return null;
  const spot = partySpot(map);
  const toggle = (next: boolean) => { setOpen(next); writeMinimapOpen(next); };

  if (!open) {
    return (
      <div className="j-minimap-dock">
        <button
          type="button"
          className="j-minimap-fab"
          onClick={() => toggle(true)}
          aria-label="Show where the party is"
          title={spot?.label ? `Party: ${spot.label}` : "Party map"}
        ><CompassIcon aria-hidden="true" className="j-ico" /></button>
      </div>
    );
  }

  return (
    <div className="j-minimap-dock">
      <section className="j-minimap-card" aria-label="Party map">
        <MiniMapView map={map} url={url} zoom={spot ? zoom : "world"} onOpen={onOpenMap} />
        <div className="j-minimap-bar">
          <span className="j-minimap-place" title={spot?.label || undefined}>
            {spot
              ? <><MapPinIcon aria-hidden="true" className="j-ico" /> {spot.label || "The party"}{spot.movedAt && <span className="opacity-60"> · {movedAgo(spot.movedAt)}</span>}</>
              : <span className="italic opacity-75">Your DM hasn’t marked the party yet</span>}
          </span>
          {spot && (
            <button
              type="button"
              className="j-minimap-btn"
              onClick={() => setZoom(zoom === "region" ? "world" : "region")}
              aria-pressed={zoom === "world"}
              title={zoom === "region" ? "Show the whole map" : "Zoom in on the party"}
            >{zoom === "region" ? "World" : "Region"}</button>
          )}
          <button type="button" className="j-minimap-btn" onClick={() => toggle(false)} aria-label="Hide the party map"><XIcon aria-hidden="true" className="j-ico" /></button>
        </div>
      </section>
    </div>
  );
}

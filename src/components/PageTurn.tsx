import { Component, createRef, useEffect, useState, type ReactNode } from "react";
import { PAGE_SETTLE_MAX_MS, PAGE_SETTLE_QUIET_MS, currentTurnStyle, leafSlice, type TurnStyle } from "@/lib/pageTurn";
import { cornerAt, easeTurn, foldAt, polygonCss } from "@/lib/pageCurl";

type Props = {
  pageKey: string;
  direction?: "next" | "prev";
  children: ReactNode;
  className?: string;
  /** Scroll the window to the top when the page changes (whole-screen turns). */
  resetScroll?: boolean;
};

/**
 * Turns a page like a book when `pageKey` changes.
 *
 * Forward: the old page peels up from its bottom-right corner and curls over
 * to the spine, showing the new page underneath. Back: the earlier page curls
 * back over onto this one. The turning pages are still copies of the page's
 * HTML (no React, no listeners), only the part on screen, and they are
 * removed the moment the turn ends. Very large pages, weak phones and
 * reduced-motion settings get a short slide instead.
 */
export function PageTurn(props: Props) {
  const [style, setStyle] = useState<TurnStyle>("off");

  useEffect(() => {
    const update = () => setStyle(currentTurnStyle());
    update();
    window.addEventListener("ember:turn-style", update);
    const mq = window.matchMedia?.("(prefers-reduced-motion: reduce)");
    mq?.addEventListener?.("change", update);
    return () => {
      window.removeEventListener("ember:turn-style", update);
      mq?.removeEventListener?.("change", update);
    };
  }, []);

  return <TurnStage {...props} turnStyle={style} />;
}

/** Pages bigger than this slide instead of turning, so phones stay smooth. */
const MAX_NODES = 2500;

type Snapshot = {
  clone: HTMLElement;
  width: number;
  height: number;
  /** How much of the old page had scrolled up past the top of the screen. */
  hiddenAbove: number;
};

class TurnStage extends Component<Props & { turnStyle: TurnStyle }> {
  private stage = createRef<HTMLDivElement>();
  private content = createRef<HTMLDivElement>();
  private overlay = createRef<HTMLDivElement>();
  private anims: Animation[] = [];
  private frame = 0;
  /** Cancels the wait for the new page to finish drawing, if one is running. */
  private cancelSettle: (() => void) | null = null;

  getSnapshotBeforeUpdate(prev: Props): Snapshot | null {
    if (prev.pageKey === this.props.pageKey || this.props.turnStyle !== "book") return null;
    const el = this.content.current;
    if (!el || typeof el.animate !== "function") return null;
    if (el.getElementsByTagName("*").length > MAX_NODES) return null;
    const rect = el.getBoundingClientRect();
    return { clone: copyPage(el), width: rect.width, height: rect.height, hiddenAbove: Math.max(0, -rect.top) };
  }

  componentDidUpdate(prev: Props, _s: unknown, snap: Snapshot | null) {
    if (prev.pageKey === this.props.pageKey) return;
    this.stop();
    if (this.props.resetScroll && window.scrollY > 0) window.scrollTo({ top: 0, behavior: "instant" as ScrollBehavior });
    if (this.props.turnStyle === "off") return;
    if (snap) this.playBook(snap);
    else this.playSlide();
  }

  componentWillUnmount() { this.stop(); }

  private stop() {
    this.cancelSettle?.();
    this.cancelSettle = null;
    if (this.frame) cancelAnimationFrame(this.frame);
    this.frame = 0;
    this.anims.forEach((a) => a.cancel());
    this.anims = [];
    const host = this.overlay.current;
    if (host) { host.replaceChildren(); host.hidden = true; }
  }

  /** Simple style: a short slide, no lasting transform (so popups aren't trapped). */
  private playSlide() {
    const el = this.content.current;
    if (!el || typeof el.animate !== "function") return;
    const reduced = !!window.matchMedia?.("(prefers-reduced-motion: reduce)").matches;
    const dx = this.props.direction === "prev" ? -28 : 28;
    const frames = reduced
      ? [{ opacity: 0.4 }, { opacity: 1 }]
      : [{ opacity: 0.2, transform: `translateX(${dx}px)` }, { opacity: 1, transform: "none" }];
    this.anims.push(el.animate(frames, { duration: reduced ? 150 : 320, easing: "ease-out" }));
  }

  /**
   * The book turn: the page peels up from its bottom-right corner, curls
   * over toward the spine showing the paper's back, and settles on the far
   * side, the way a page of a printed book turns. Going back plays the same
   * turn in reverse with the earlier page coming over onto this one.
   */
  private playBook(snap: Snapshot) {
    const host = this.overlay.current;
    const content = this.content.current;
    if (!host || !content) return;
    // Many pages draw a short "loading" state first and fill in a moment
    // later. Hold the old page still over it until the new page has
    // settled, so the turn never shows a half-drawn page or a reload-like
    // flash, then turn onto the finished page.
    const first = content.getBoundingClientRect();
    const cover = leafSlice({ newTop: first.top, newHeight: Math.max(first.height, window.innerHeight), oldHeight: snap.height - snap.hiddenAbove, viewport: window.innerHeight });
    if (cover.height <= 0) { this.playSlide(); return; }
    const still = div("j-curl-flat");
    still.append(makeFace(snap.clone, snap.hiddenAbove, Math.max(1, snap.width)));
    host.hidden = false;
    host.style.top = `${cover.top}px`;
    host.style.height = `${cover.height}px`;
    host.replaceChildren(still);
    this.cancelSettle = waitUntilSettled(content, () => {
      this.cancelSettle = null;
      host.replaceChildren();
      this.runBook(snap, host, content);
    });
  }

  private runBook(snap: Snapshot, host: HTMLDivElement, content: HTMLDivElement) {
    const now = content.getBoundingClientRect();
    const slice = leafSlice({ newTop: now.top, newHeight: now.height, oldHeight: snap.height - snap.hiddenAbove, viewport: window.innerHeight });
    if (slice.height <= 0) { host.hidden = true; this.playSlide(); return; }

    const w = Math.max(1, snap.width);
    const h = slice.height;
    const back = this.props.direction === "prev";
    const phone = window.innerWidth <= 720;
    const duration = phone ? 700 : 900;

    host.hidden = false;
    host.style.top = `${slice.top}px`;
    host.style.height = `${h}px`;

    // The page lying flat: the old page going forward, the earlier page coming back.
    let under: HTMLElement | null = null;
    let flatFace: HTMLElement;
    if (back) {
      under = div("j-curl-under");
      under.append(makeFace(snap.clone, snap.hiddenAbove, w));
      const newHidden = Math.max(0, -now.top);
      flatFace = makeFace(copyPage(content), newHidden, w);
    } else {
      flatFace = makeFace(snap.clone, snap.hiddenAbove, w);
    }
    const flat = div("j-curl-flat");
    flat.append(flatFace);
    const reveal = div("j-curl-reveal-shade");
    const flapWrap = div("j-curl-flap-wrap");
    const flap = div("j-curl-flap");
    const flapShade = div("j-curl-flap-shade");
    flap.append(flapShade);
    flapWrap.append(flap);
    if (under) host.append(under);
    host.append(flat, reveal, flapWrap);

    const reach = Math.hypot(w, h) * 2;
    for (const strip of [reveal, flapShade]) {
      strip.style.width = `${reach}px`;
      strip.style.transformOrigin = `${reach / 2}px 0px`;
    }

    const draw = (progress: number) => {
      const fold = foldAt(w, h, cornerAt(progress, w, h));
      if (!fold) {
        flat.style.clipPath = "none";
        flapWrap.style.visibility = reveal.style.visibility = "hidden";
        return;
      }
      flapWrap.style.visibility = reveal.style.visibility = "visible";
      flat.style.clipPath = polygonCss(fold.flat);
      flap.style.clipPath = polygonCss(fold.lifted);
      flap.style.transform = `matrix(${fold.mirror.join(",")})`;
      const lift = Math.sin(Math.PI * progress);
      for (const strip of [reveal, flapShade]) {
        strip.style.left = `${fold.mid.x - reach / 2}px`;
        strip.style.top = `${fold.mid.y}px`;
        strip.style.transform = `rotate(${fold.angle}deg)`;
      }
      reveal.style.opacity = String(0.35 + 0.65 * lift);
      flapShade.style.opacity = String(0.5 + 0.5 * lift);
    };

    const start = performance.now();
    const step = (t: number) => {
      const raw = Math.min(1, (t - start) / duration);
      const eased = easeTurn(raw);
      draw(back ? 1 - eased : eased);
      if (raw < 1) this.frame = requestAnimationFrame(step);
      else this.stop();
    };
    draw(back ? 1 : 0);
    this.frame = requestAnimationFrame(step);
  }

  render() {
    const { children, className = "", pageKey } = this.props;
    return (
      <div ref={this.stage} className={`j-turn-stage ${className}`} data-turn={this.props.turnStyle}>
        <div ref={this.content} key={pageKey} className="j-turn-page">
          {children}
        </div>
        <div ref={this.overlay} className="j-turn-overlay" aria-hidden="true" hidden />
      </div>
    );
  }
}

/**
 * Calls done once the page has stopped changing for PAGE_SETTLE_QUIET_MS, or
 * after PAGE_SETTLE_MAX_MS at the latest. Returns a function that cancels it.
 */
function waitUntilSettled(el: HTMLElement, done: () => void): () => void {
  if (typeof MutationObserver === "undefined") { done(); return () => {}; }
  let quiet = 0;
  let finished = false;
  const finish = () => {
    if (finished) return;
    finished = true;
    observer.disconnect();
    window.clearTimeout(quiet);
    window.clearTimeout(cap);
    done();
  };
  const observer = new MutationObserver(() => {
    window.clearTimeout(quiet);
    quiet = window.setTimeout(finish, PAGE_SETTLE_QUIET_MS);
  });
  observer.observe(el, { childList: true, subtree: true, characterData: true });
  quiet = window.setTimeout(finish, PAGE_SETTLE_QUIET_MS);
  const cap = window.setTimeout(finish, PAGE_SETTLE_MAX_MS);
  return () => {
    if (finished) return;
    finished = true;
    observer.disconnect();
    window.clearTimeout(quiet);
    window.clearTimeout(cap);
  };
}

/** A still copy of the page: no ids, no focus, current form values kept. */
function copyPage(el: HTMLElement): HTMLElement {
  const clone = el.cloneNode(true) as HTMLElement;
  const from = el.querySelectorAll("input, textarea, select");
  const to = clone.querySelectorAll("input, textarea, select");
  from.forEach((f, i) => {
    const t = to[i];
    if (!t) return;
    if (f instanceof HTMLTextAreaElement) t.textContent = f.value;
    else if (f instanceof HTMLInputElement) {
      if (f.type === "checkbox" || f.type === "radio") t.toggleAttribute("checked", f.checked);
      else if (f.type !== "file" && f.type !== "password") t.setAttribute("value", f.value);
    } else if (f instanceof HTMLSelectElement) {
      t.querySelectorAll("option").forEach((o, j) => o.toggleAttribute("selected", j === f.selectedIndex));
    }
  });
  clone.removeAttribute("id");
  clone.querySelectorAll("[id]").forEach((n) => n.removeAttribute("id"));
  clone.querySelectorAll("[autofocus]").forEach((n) => n.removeAttribute("autofocus"));
  // Pictures already on screen are drawn straight away, not loaded again.
  clone.querySelectorAll("img").forEach((img) => { img.loading = "eager"; img.decoding = "sync"; });
  return clone;
}

/** A copy of a page, lined up with the part of it that is on screen. */
function makeFace(clone: HTMLElement, hiddenAbove: number, width: number): HTMLElement {
  const face = div("j-curl-face");
  face.style.width = `${width}px`;
  face.style.transform = `translateY(${-hiddenAbove}px)`;
  face.append(clone);
  return face;
}

function div(className: string): HTMLElement {
  const d = document.createElement("div");
  d.className = className;
  return d;
}

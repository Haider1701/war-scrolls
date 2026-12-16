import { Component, createRef, useEffect, useState, type ReactNode } from "react";
import { currentTurnStyle, leafSlice, type TurnStyle } from "@/lib/pageTurn";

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
 * Forward: the old page lifts off at the spine and turns over to the left,
 * showing the new page underneath. Back: the earlier page turns in from the
 * left and lands on top. The turning pages are still copies of the page's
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
const EASE = "cubic-bezier(0.37, 0, 0.2, 1)";
const PERSPECTIVE = "perspective(2400px)";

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

  private playBook(snap: Snapshot) {
    const host = this.overlay.current;
    const content = this.content.current;
    if (!host || !content) return;
    const now = content.getBoundingClientRect();
    const slice = leafSlice({ newTop: now.top, newHeight: now.height, oldHeight: snap.height - snap.hiddenAbove, viewport: window.innerHeight });
    if (slice.height <= 0) { this.playSlide(); return; }

    const phone = window.innerWidth <= 720;
    const duration = phone ? 560 : 760;
    host.hidden = false;
    host.style.top = `${slice.top}px`;
    host.style.height = `${slice.height}px`;

    const oldLeafHeight = Math.min(slice.height, snap.height - snap.hiddenAbove);
    // Opacity never goes on the leaf itself: that would flatten it, and the
    // back of the page would show a mirror image instead of plain paper.
    const turned = [
      { transform: `${PERSPECTIVE} rotateY(0deg)` },
      { transform: `${PERSPECTIVE} rotateY(-70deg) skewY(-2deg)`, offset: 0.45 },
      { transform: `${PERSPECTIVE} rotateY(-178deg)` },
    ];

    if (this.props.direction !== "prev") {
      // The old page lifts off at the spine and turns away to the left.
      const shade = makeShade("j-leaf-under-shade");
      const leaf = makeLeaf(snap.clone, snap.hiddenAbove, snap.width, oldLeafHeight);
      host.append(shade, leaf);
      this.anims.push(
        leaf.animate(turned, { duration, easing: EASE, fill: "forwards" }),
        leaf.querySelector<HTMLElement>(".j-leaf-front-shade")!.animate(
          [{ opacity: 0 }, { opacity: 0.6, offset: 0.45 }, { opacity: 0.9 }], { duration, easing: EASE, fill: "forwards" }),
        shade.animate([{ opacity: 0.7 }, { opacity: 0 }], { duration, easing: "ease-out", fill: "forwards" }),
        // The paper back fades as it lands on the far side of the spine.
        leaf.querySelector<HTMLElement>(".j-leaf-back")!.animate(
          [{ opacity: 1 }, { opacity: 1, offset: 0.8 }, { opacity: 0 }], { duration, fill: "forwards" }),
      );
    } else {
      // Back: the old page stays still and the earlier page turns in from the
      // left, landing on top of it. That page's face is a copy of the new page.
      const newHidden = Math.max(0, -now.top);
      const still = makeLeaf(snap.clone, snap.hiddenAbove, snap.width, oldLeafHeight, false);
      const shade = makeShade("j-leaf-under-shade");
      still.append(shade);
      const incoming = makeLeaf(copyPage(content), newHidden, now.width, Math.min(slice.height, now.height - newHidden));
      host.append(still, incoming);
      this.anims.push(
        incoming.animate([...turned].reverse().map((f) => ("offset" in f ? { ...f, offset: 0.55 } : f)),
          { duration, easing: EASE, fill: "forwards" }),
        incoming.querySelector<HTMLElement>(".j-leaf-back")!.animate(
          [{ opacity: 0 }, { opacity: 1, offset: 0.2 }, { opacity: 1 }], { duration, fill: "forwards" }),
        incoming.querySelector<HTMLElement>(".j-leaf-front-shade")!.animate(
          [{ opacity: 0.9 }, { opacity: 0.6, offset: 0.55 }, { opacity: 0 }], { duration, easing: EASE, fill: "forwards" }),
        shade.animate([{ opacity: 0 }, { opacity: 0.6 }], { duration, easing: "ease-in", fill: "forwards" }),
      );
    }
    this.anims[0].finished.then(() => this.stop(), () => { /* cancelled by a newer turn */ });
  }

  render() {
    const { children, className = "", pageKey } = this.props;
    return (
      <div ref={this.stage} className={`j-turn-stage ${className}`}>
        <div ref={this.content} key={pageKey} className="j-turn-page">
          {children}
        </div>
        <div ref={this.overlay} className="j-turn-overlay" aria-hidden="true" hidden />
      </div>
    );
  }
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
  return clone;
}

/**
 * One page of paper: the copied page on the front, plain paper on the back,
 * hinged at its left edge (the spine).
 */
function makeLeaf(clone: HTMLElement, hiddenAbove: number, width: number, height: number, turning = true): HTMLElement {
  const leaf = document.createElement("div");
  leaf.className = turning ? "j-leaf" : "j-leaf j-leaf-still";
  leaf.style.height = `${Math.max(0, height)}px`;
  const front = document.createElement("div");
  front.className = "j-leaf-front";
  const face = document.createElement("div");
  face.className = "j-leaf-face";
  face.style.width = `${width}px`;
  face.style.transform = `translateY(${-hiddenAbove}px)`;
  face.append(clone);
  front.append(face);
  if (turning) front.append(makeShade("j-leaf-front-shade"));
  leaf.append(front);
  if (turning) leaf.append(makeShade("j-leaf-back"));
  return leaf;
}

function makeShade(className: string): HTMLElement {
  const s = document.createElement("div");
  s.className = className;
  return s;
}

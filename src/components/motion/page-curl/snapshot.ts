/**
 * The page-turn "photo" of the outgoing page, in two steps:
 *
 *  captureContent()  at click time: the page content only (DOM → canvas).
 *                     This is the slow part; it runs while the live page stays
 *                     on screen and the doodles keep gliding (they're on the compositor).
 *  composeScreen()   at the instant the new page commits: paper + the three
 *                     doodle planes exactly where they are *now* + vignette +
 *                     that content. Synchronous and cheap, so the turn starts
 *                     from a pixel-identical frame with no freeze and no jump.
 */
import { type Context, createContext, domToCanvas } from "modern-screenshot";

export type Snapshot = { canvas: HTMLCanvasElement; w: number; h: number };
export type ContentShot = { page: HTMLCanvasElement; scrollY: number; scale: number; w: number; h: number };

const PAPER = "#f4f0e8";

/* ---- doodle tiles, decoded once so composing stays synchronous ---- */
const tiles = new Map<string, HTMLImageElement>();
function tile(src: string) {
  let img = tiles.get(src);
  if (!img) {
    img = new Image();
    img.src = src;
    tiles.set(src, img);
    void img.decode().catch(() => undefined);
  }
  return img;
}

/** Skip excluded nodes and anything entirely below the fold (removing those never shifts what's visible). */
function keep(n: Node) {
  if (!(n instanceof Element)) return true;
  if (n.hasAttribute("data-no-snapshot")) return false;
  const r = n.getBoundingClientRect();
  return !(r.top > window.innerHeight + 40 && r.height >= 0 && getComputedStyle(n).position !== "fixed");
}

/*
 * One long-lived capture context for the page wrapper: fonts and images are
 * fetched and inlined once, so later page turns only clone the DOM.
 */
let shared: { node: HTMLElement; ctx: Promise<Context<HTMLElement>> } | null = null;
function contextFor(node: HTMLElement) {
  if (!shared || shared.node !== node) {
    shared = { node, ctx: createContext(node, { backgroundColor: null, autoDestruct: false, filter: keep }) };
  }
  return shared.ctx;
}

const srcOf = (el: HTMLElement) => /url\("?([^")]+)"?\)/.exec(el.style.backgroundImage)?.[1] ?? "";

/** Call when idle so the first page turn doesn't pay for font embedding or tile decoding. */
export function warmSnapshot(node: HTMLElement) {
  void contextFor(node);
  for (const el of document.querySelectorAll<HTMLElement>(".doodle-plane")) tile(srcOf(el));
}

export async function captureContent(content: HTMLElement): Promise<ContentShot> {
  const w = window.innerWidth;
  const h = window.innerHeight;
  const scale = Math.min(window.devicePixelRatio || 1, 1.5);
  const scrollY = window.scrollY;
  const c = await contextFor(content);
  c.scale = scale;
  c.width = content.offsetWidth;
  c.height = Math.min(content.scrollHeight, scrollY + h + 4);
  const page = await domToCanvas(c);
  return { page, scrollY, scale, w, h };
}

/** Synchronous: paper + live doodle positions + vignette + captured content. */
export function composeScreen(shot: ContentShot): Snapshot {
  const { w, h, scale, scrollY, page } = shot;
  const canvas = document.createElement("canvas");
  canvas.width = Math.round(w * scale);
  canvas.height = Math.round(h * scale);
  const ctx = canvas.getContext("2d");
  if (!ctx) throw new Error("2d");
  ctx.scale(scale, scale);

  ctx.fillStyle = PAPER;
  ctx.fillRect(0, 0, w, h);
  for (const el of document.querySelectorAll<HTMLElement>(".doodle-plane")) {
    const img = tile(srcOf(el));
    if (!img.complete || !img.naturalWidth) continue;
    const t = getComputedStyle(el).transform;
    const m = new DOMMatrix(t === "none" ? undefined : t);
    const size = Number.parseFloat(el.style.backgroundSize) || img.naturalWidth;
    const pattern = ctx.createPattern(img, "repeat");
    if (!pattern) continue;
    pattern.setTransform(new DOMMatrix().translate(el.offsetLeft + m.m41, el.offsetTop + m.m42).scale(size / img.naturalWidth));
    ctx.globalAlpha = Number.parseFloat(el.style.opacity) || 0.1;
    ctx.fillStyle = pattern;
    ctx.fillRect(0, 0, w, h);
  }
  ctx.globalAlpha = 1;
  const vignette = ctx.createRadialGradient(w / 2, h * 0.4, Math.min(w, h) * 0.3, w / 2, h * 0.4, Math.max(w, h) * 0.75);
  vignette.addColorStop(0, "rgba(150,110,50,0)");
  vignette.addColorStop(1, "rgba(150,110,50,0.12)");
  ctx.fillStyle = vignette;
  ctx.fillRect(0, 0, w, h);

  ctx.setTransform(1, 0, 0, 1, 0, 0);
  ctx.drawImage(page, 0, Math.round(scrollY * scale), canvas.width, canvas.height, 0, 0, canvas.width, canvas.height);
  return { canvas, w, h };
}

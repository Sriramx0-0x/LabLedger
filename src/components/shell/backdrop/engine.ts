/**
 * The squares backdrop engine: a graph-paper grid drawn on fixed canvases
 * behind the page, with one "scene" (night sky, maze, sand) animating it.
 *
 * Canvases, bottom to top:
 *   layer  persistent drawing a scene builds up (maze corridors, sand piles)
 *   live   cleared every frame: sparks (twinkles, pulses) and moving bits
 *   veil   paper-coloured patches behind headings and paragraphs, so text
 *          never sits on a busy background (redrawn on scroll / resize)
 *   lines  the faint grid, redrawn only on resize / theme change
 *   hot    the same grid in pen blue, masked to a circle round the mouse (CSS mask)
 *
 * Sparks use an "active list": only lit squares are visited each frame, so a
 * quiet page costs almost nothing. The loop stops entirely when the tab is
 * hidden, the user paused it, or nothing is left to draw.
 */

export type ThemeName = "light" | "dark";

export interface Scene {
  /** Start over (new size, new colours). Must clear anything it drew on `layer`. */
  reset(e: Engine, t: number): void;
  /** Advance by dt milliseconds (already clamped). */
  step(e: Engine, dt: number, t: number): void;
  /** Draw per-frame things on `e.live` (already cleared, sparks already drawn). */
  draw?(e: Engine, t: number): void;
}

export type Canvases = Record<"lines" | "hot" | "layer" | "live" | "veil", HTMLCanvasElement>;

const CALM_SELECTOR = "main :is(h1, h2, h3, p), [data-calm]";
const VEIL_PAD = 6;
const FRAME_MS = 1000 / 30 - 2; // a little slack so a 60 Hz screen lands on every other frame

// Spark envelope: quick grow-in (first 16%), slow shrink-out.
const env = (u: number) => (u < 0.16 ? 1 - (1 - u / 0.16) ** 3 : (1 - (u - 0.16) / 0.84) ** 2);

function ctx2d(c: HTMLCanvasElement) {
  const x = c.getContext("2d");
  if (!x) throw new Error("canvas 2d unavailable");
  return x;
}

export function hexToRgb(hex: string): [number, number, number] {
  const h = hex.trim().replace("#", "");
  const n = Number.parseInt(h.length === 3 ? [...h].map((c) => c + c).join("") : h.slice(0, 6), 16);
  return [(n >> 16) & 255, (n >> 8) & 255, n & 255];
}
const mix = (a: number[], b: number[], t: number) => `rgb(${a.map((x, i) => Math.round(x * t + (b[i] ?? 0) * (1 - t))).join(",")})`;

export class Engine {
  /** square size in CSS px */
  C = 12;
  cols = 0;
  rows = 0;
  W = 0;
  H = 0;
  dark = false;
  /** colour table: [0..2] scene palette, [3] check-in green, [4] QR blue */
  colors: string[] = ["#000", "#000", "#000", "#000", "#000"];
  readonly lines: CanvasRenderingContext2D;
  readonly hot: CanvasRenderingContext2D;
  readonly layer: CanvasRenderingContext2D;
  readonly live: CanvasRenderingContext2D;
  readonly veil: CanvasRenderingContext2D;
  readonly rand = Math.random;

  private scene: Scene | null = null;
  private paper = "#f4f0e8";
  private lineColor = "";
  private hotColor = "";
  private paused = false;
  private raf = 0;
  private last = 0;
  // sparks (active list)
  private n = 0;
  private born = new Float32Array(0);
  private dur = new Float32Array(0);
  private peak = new Float32Array(0);
  private col = new Uint8Array(0);
  private act = new Uint8Array(0);
  private list = new Int32Array(0);
  /** 1 where a square sits under text: sparks skip it */
  block = new Uint8Array(0);

  constructor(private readonly canvases: Canvases) {
    this.lines = ctx2d(canvases.lines);
    this.hot = ctx2d(canvases.hot);
    this.layer = ctx2d(canvases.layer);
    this.live = ctx2d(canvases.live);
    this.veil = ctx2d(canvases.veil);
  }

  /* ───────────── setup ───────────── */

  /** Re-measure. Height-only shrinks (a phone's address bar sliding) don't restart the scene. */
  resize(force = false) {
    const W = window.innerWidth;
    const H = Math.max(window.innerHeight, W === this.W ? this.H : 0);
    if (!force && W === this.W && H === this.H) return;
    this.W = W;
    this.H = H;
    this.C = W < 640 ? 10 : 12;
    // 1x density on purpose: squares are pixel art, CSS scales them up crisply
    // (image-rendering: pixelated), and a 2x canvas would be 4x the pixels to fill.
    const d = 1;
    for (const c of Object.values(this.canvases)) {
      c.width = Math.round(W * d);
      c.height = Math.round(H * d);
      c.style.height = `${H}px`;
      ctx2d(c).setTransform(d, 0, 0, d, 0, 0);
    }
    this.cols = Math.ceil(W / this.C);
    this.rows = Math.ceil(H / this.C);
    const N = this.cols * this.rows;
    this.n = 0;
    this.born = new Float32Array(N);
    this.dur = new Float32Array(N);
    this.peak = new Float32Array(N);
    this.col = new Uint8Array(N);
    this.act = new Uint8Array(N);
    this.list = new Int32Array(N);
    this.block = new Uint8Array(N);
    this.drawLines();
    this.measureCalm();
    this.restartScene();
  }

  /** Colours come from the page tokens, so the grid always matches the theme. */
  setColors(theme: ThemeName, palette: readonly string[], pulses: { checkin: string; qr: string }) {
    const css = getComputedStyle(document.documentElement);
    const ink = hexToRgb(css.getPropertyValue("--ink") || "#1c1914");
    const paper = hexToRgb(css.getPropertyValue("--paper") || "#f4f0e8");
    const blue = hexToRgb(css.getPropertyValue("--pen-blue") || "#2a4778");
    this.dark = theme === "dark";
    this.paper = `rgb(${paper.join(",")})`;
    this.lineColor = mix(ink, paper, this.dark ? 0.08 : 0.075);
    this.hotColor = mix(blue, paper, this.dark ? 0.45 : 0.32);
    this.colors = [...palette.slice(0, 3), pulses.checkin, pulses.qr];
    if (this.W) {
      this.drawLines();
      this.drawVeil();
      this.restartScene(); // drawn layers used the old colours
    }
  }

  setScene(scene: Scene | null) {
    this.scene = scene;
    this.restartScene();
  }

  setPaused(p: boolean) {
    this.paused = p;
    this.kick();
  }

  /* ───────────── drawing helpers for scenes ───────────── */

  /** Fill one grid square. `scale` < 1 draws it smaller, centred. */
  cell(ctx: CanvasRenderingContext2D, x: number, y: number, scale = 1) {
    const C = this.C;
    const s = (C - 1) * scale;
    const o = (C - 1 - s) / 2;
    ctx.fillRect(x * C + 1 + o, y * C + 1 + o, s, s);
  }

  /** Light a square for `d` ms, peaking at `pk` (0–1), after `delay` ms. */
  spark(x: number, y: number, pk: number, c: number, delay: number, d: number, t: number) {
    if (x < 0 || y < 0 || x >= this.cols || y >= this.rows) return;
    const i = y * this.cols + x;
    if (this.block[i]) return;
    if (this.act[i]) {
      const u = (t - this.born[i]) / this.dur[i];
      if (u >= 0 && u < 1 && this.peak[i] * env(u) > pk * 0.7) return; // already brighter
    } else {
      this.act[i] = 1;
      this.list[this.n++] = i;
    }
    this.born[i] = t + delay;
    this.dur[i] = d;
    this.peak[i] = pk;
    this.col[i] = c;
    this.kick();
  }

  /** A glow spreading outward from a rectangle's edges (a point is a 0-size rect). */
  halo(r: { left: number; right: number; top: number; bottom: number }, M: number, c: number, pk: number, d: number, speed: number) {
    const C = this.C;
    const t = performance.now();
    const x0 = Math.floor(r.left / C);
    const x1 = Math.floor(r.right / C);
    const y0 = Math.floor(r.top / C);
    const y1 = Math.floor(r.bottom / C);
    for (let y = Math.max(0, y0 - M); y <= Math.min(this.rows - 1, y1 + M); y++) {
      for (let x = Math.max(0, x0 - M); x <= Math.min(this.cols - 1, x1 + M); x++) {
        const dx = x < x0 ? x0 - x : x > x1 ? x - x1 : 0;
        const dy = y < y0 ? y0 - y : y > y1 ? y - y1 : 0;
        const e = Math.hypot(dx, dy);
        if (e > M || (dx === 0 && dy === 0)) continue; // ring outside the element, not under it
        const f = e / M;
        if (this.rand() > 0.9 - f * 0.75) continue;
        this.spark(x, y, pk * (1 - f) ** 1.3, c, e * speed + this.rand() * 90, d, t);
      }
    }
  }

  /* ───────────── calm zones (text) ───────────── */

  private calmRects: DOMRect[] = [];

  /** Find text on screen; sparks avoid it and the veil softens whatever is under it. */
  measureCalm() {
    if (!this.block.length) return;
    this.block.fill(0);
    const C = this.C;
    const rects: DOMRect[] = [];
    for (const el of document.querySelectorAll(CALM_SELECTOR)) {
      const r = el.getBoundingClientRect();
      if (r.bottom < 0 || r.top > this.H || r.width === 0 || r.height === 0) continue;
      rects.push(r);
      const x0 = Math.max(0, Math.floor((r.left - VEIL_PAD) / C));
      const x1 = Math.min(this.cols - 1, Math.floor((r.right + VEIL_PAD) / C));
      const y0 = Math.max(0, Math.floor((r.top - VEIL_PAD) / C));
      const y1 = Math.min(this.rows - 1, Math.floor((r.bottom + VEIL_PAD) / C));
      for (let y = y0; y <= y1; y++) this.block.fill(1, y * this.cols + x0, y * this.cols + x1 + 1);
    }
    this.calmRects = rects;
    this.drawVeil();
  }

  private drawVeil() {
    const v = this.veil;
    v.clearRect(0, 0, this.W, this.H);
    v.fillStyle = this.paper;
    v.globalAlpha = 0.82;
    v.beginPath();
    for (const r of this.calmRects) {
      v.roundRect(r.left - VEIL_PAD, r.top - VEIL_PAD, r.width + VEIL_PAD * 2, r.height + VEIL_PAD * 2, 6);
    }
    v.fill();
    v.globalAlpha = 1;
  }

  /* ───────────── loop ───────────── */

  private drawLines() {
    for (const [c, f] of [
      [this.lines, this.lineColor],
      [this.hot, this.hotColor],
    ] as const) {
      c.clearRect(0, 0, this.W, this.H);
      c.fillStyle = f;
      for (let x = 0; x <= this.cols; x++) c.fillRect(x * this.C, 0, 1, this.H);
      for (let y = 0; y <= this.rows; y++) c.fillRect(0, y * this.C, this.W, 1);
    }
  }

  private restartScene() {
    if (!this.W) return;
    this.layer.clearRect(0, 0, this.W, this.H);
    this.live.clearRect(0, 0, this.W, this.H);
    this.n = 0;
    this.act.fill(0);
    this.scene?.reset(this, performance.now());
    this.kick();
  }

  private running() {
    return !this.paused && !document.hidden;
  }

  kick() {
    if (!this.raf && this.W && this.running()) this.raf = requestAnimationFrame(this.loop);
  }

  private loop = (t: number) => {
    this.raf = 0;
    if (!this.running()) {
      this.last = 0;
      return; // frozen on the last frame; kick() resumes
    }
    // ambient motion at 30 fps is plenty, and halves the drawing work
    if (this.last && t - this.last < FRAME_MS) {
      this.raf = requestAnimationFrame(this.loop);
      return;
    }
    const dt = Math.min(64, t - (this.last || t));
    this.last = t;
    this.scene?.step(this, dt, t);
    this.renderSparks(t);
    this.scene?.draw?.(this, t);
    if (this.scene || this.n) this.raf = requestAnimationFrame(this.loop);
    else this.last = 0;
  };

  private renderSparks(t: number) {
    const ctx = this.live;
    ctx.clearRect(0, 0, this.W, this.H);
    let fs = -1;
    for (let k = this.n - 1; k >= 0; k--) {
      const i = this.list[k] as number;
      const u = (t - (this.born[i] as number)) / (this.dur[i] as number);
      if (u >= 1 || this.block[i]) {
        this.act[i] = 0;
        this.list[k] = this.list[--this.n] as number;
        continue;
      }
      if (u < 0) continue;
      const e = env(u);
      const v = (this.peak[i] as number) * e;
      if (v < 0.01) continue;
      if (this.col[i] !== fs) {
        fs = this.col[i] as number;
        ctx.fillStyle = this.colors[fs] ?? "#000";
      }
      ctx.globalAlpha = Math.min(1, v);
      this.cell(ctx, i % this.cols, (i / this.cols) | 0, 0.3 + 0.7 * e);
    }
    ctx.globalAlpha = 1;
  }

  destroy() {
    cancelAnimationFrame(this.raf);
    this.raf = 0;
    this.scene = null;
  }
}

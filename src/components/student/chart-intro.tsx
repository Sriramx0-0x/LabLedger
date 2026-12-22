"use client";
/**
 * The opening move of the student's chart.
 *
 * The two lines (you, the class average) start as ribbons of cloth standing on a
 * tilted floor. They rise and ripple, then the camera swings round to the front
 * and the depth folds away until the ribbons ARE the flat chart underneath, which
 * then takes over (tooltips, keyboard, screen-reader label).
 *
 * How it lands exactly on the real chart: before drawing, we read the real chart's
 * own gridlines out of its SVG (where 0 and the top mark are, where the first and
 * last lab sit). The last frame of the projection maps
 * every point onto those pixels, so the hand-over is seamless.
 *
 * Drawn on a 2D canvas with a small hand-rolled 3D projection (no WebGL): it runs
 * on any phone, and only for ~4.5 s.
 */
import { type RefObject, useEffect, useRef } from "react";

type Pt = { x: number; y: number };
type Ink = { you: string; cls: string; grid: string; text: string; paper: string; dots: string[] };

const DURATION = 4600; // ms
const clamp = (v: number, a = 0, b = 1) => Math.min(b, Math.max(a, v));
const lerp = (a: number, b: number, t: number) => a + (b - a) * t;
const easeOut = (t: number) => 1 - (1 - t) ** 3;
const easeInOut = (t: number) => (t < 0.5 ? 4 * t * t * t : 1 - (-2 * t + 2) ** 3 / 2);

/** Smooth curve through points without overshoot (monotone cubic, the same idea as the chart's "monotone" line). */
function monotone(pts: Pt[], per = 12): Pt[] {
  const n = pts.length;
  if (n < 2) return pts.slice();
  const d: number[] = [];
  for (let i = 0; i < n - 1; i++) d.push((pts[i + 1]!.y - pts[i]!.y) / (pts[i + 1]!.x - pts[i]!.x));
  const m = pts.map((_, i) => (i === 0 ? d[0]! : i === n - 1 ? d[n - 2]! : d[i - 1]! * d[i]! <= 0 ? 0 : (d[i - 1]! + d[i]!) / 2));
  for (let i = 0; i < n - 1; i++) {
    if (d[i] === 0) {
      m[i] = 0;
      m[i + 1] = 0;
      continue;
    }
    const a = m[i]! / d[i]!;
    const b = m[i + 1]! / d[i]!;
    const s = a * a + b * b;
    if (s > 9) {
      const t = 3 / Math.sqrt(s);
      m[i] = t * a * d[i]!;
      m[i + 1] = t * b * d[i]!;
    }
  }
  const out: Pt[] = [];
  for (let i = 0; i < n - 1; i++) {
    const p = pts[i]!;
    const q = pts[i + 1]!;
    const h = q.x - p.x;
    for (let k = 0; k < per; k++) {
      const t = k / per;
      const t2 = t * t;
      const t3 = t2 * t;
      out.push({
        x: p.x + t * h,
        y: (2 * t3 - 3 * t2 + 1) * p.y + (t3 - 2 * t2 + t) * h * m[i]! + (-2 * t3 + 3 * t2) * q.y + (t3 - t2) * h * m[i + 1]!,
      });
    }
  }
  out.push(pts[n - 1]!);
  return out;
}

/** "var(--tier-good)" → the actual colour, so the canvas can paint it. */
function resolve(el: Element, c: string) {
  const m = /^var\((--[\w-]+)\)$/.exec(c.trim());
  return m ? getComputedStyle(el).getPropertyValue(m[1]!).trim() || "#888" : c;
}

function rgb(c: string): [number, number, number] {
  const x = document.createElement("canvas").getContext("2d");
  if (!x) return [128, 128, 128];
  x.fillStyle = c;
  const v = x.fillStyle; // normalised to #rrggbb
  return [Number.parseInt(v.slice(1, 3), 16), Number.parseInt(v.slice(3, 5), 16), Number.parseInt(v.slice(5, 7), 16)];
}

/**
 * Where the real chart put things, in px from the top-left of `host`.
 * null until the chart has drawn its axes (it measures itself first).
 */
function measure(host: HTMLElement, count: number, maxMark: number) {
  const box = host.getBoundingClientRect();
  // The horizontal gridlines give the plot area: their ends are the first and last
  // lab, their heights are 0 … maxMark. The chart spaces labs evenly between those
  // ends (a "point" scale), so every lab's x follows from them.
  const lines = [...host.querySelectorAll(".recharts-cartesian-grid-horizontal line")].map((l) => {
    const r = l.getBoundingClientRect();
    return { y: r.top + r.height / 2 - box.top, x0: r.left - box.left, x1: r.right - box.left };
  });
  if (count < 1 || lines.length < 2 || box.width === 0) return null;
  lines.sort((a, b) => a.y - b.y);
  const top = lines[0]!;
  const bottom = lines[lines.length - 1]!;
  if (bottom.x1 - bottom.x0 < 10) return null;
  const xs = Array.from({ length: count }, (_, i) =>
    count === 1 ? (bottom.x0 + bottom.x1) / 2 : bottom.x0 + ((bottom.x1 - bottom.x0) * i) / (count - 1),
  );
  const yOf = (v: number) => bottom.y + (top.y - bottom.y) * (v / maxMark);
  return { w: box.width, h: box.height, xs, yOf, grid: lines.map((l) => l.y), x0: bottom.x0, x1: bottom.x1, y0: bottom.y, y1: top.y };
}

export function ChartIntro({
  host,
  you,
  cls,
  dotColors,
  maxMark,
  bar,
  onDone,
}: {
  /** The box holding the real chart (its SVG is measured, then this canvas sits on top). */
  host: RefObject<HTMLDivElement | null>;
  you: (number | null)[];
  cls: (number | null)[];
  /** One colour per point of `you` (the score-band colour of each mark). */
  dotColors: string[];
  maxMark: number;
  /** The thin progress bar above the chart: scaled 0 → 1 as the intro plays. */
  bar: RefObject<HTMLDivElement | null>;
  onDone: () => void;
}) {
  const cv = useRef<HTMLCanvasElement>(null);
  const done = useRef(onDone);
  done.current = onDone;

  useEffect(() => {
    const el = host.current;
    const canvas = cv.current;
    const ctx = canvas?.getContext("2d");
    if (!el || !canvas || !ctx) {
      done.current();
      return;
    }
    let raf = 0;
    let finished = false;
    const finish = () => {
      if (finished) return;
      finished = true;
      cancelAnimationFrame(raf);
      if (bar.current) bar.current.style.transform = "scaleX(1)";
      done.current();
    };

    // wait for the start-up loader to leave and the chart to come into view, then for it to lay out (max ~2 s)
    let tries = 0;
    const wait = () => {
      // Start once the loader has gone AND the chart is on screen (on a phone it's below the
      // figures, so it waits for the student to scroll to it). Waiting doesn't count against us.
      const r = el.getBoundingClientRect();
      const onScreen = r.top < window.innerHeight * 0.7 && r.bottom > window.innerHeight * 0.25;
      if (!document.querySelector(".app-loader") && onScreen) {
        const m = measure(el, you.length, maxMark);
        if (m) return begin(m);
        if (++tries > 120) return finish(); // the chart never laid out: just show it
      }
      raf = requestAnimationFrame(wait);
    };

    const begin = (M: NonNullable<ReturnType<typeof measure>>) => {
      const dpr = Math.min(2, window.devicePixelRatio || 1);
      canvas.width = Math.round(M.w * dpr);
      canvas.height = Math.round(M.h * dpr);
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);

      const ink: Ink = {
        you: resolve(el, "var(--pen-blue)"),
        cls: resolve(el, "var(--ink-3)"),
        grid: resolve(el, "var(--rule-strong)"),
        text: resolve(el, "var(--ink-2)"),
        paper: resolve(el, "var(--paper-light)"),
        dots: dotColors.map((c) => resolve(el, c)),
      };
      const youRGB = rgb(ink.you);
      const clsRGB = rgb(ink.cls);
      const font = getComputedStyle(el).fontFamily;

      // final 2D positions, exactly where the real chart draws them
      const pts = (vals: (number | null)[]) => vals.flatMap((v, i) => (v == null ? [] : [{ x: M.xs[i]!, y: M.yOf(v) }]));
      const youPts = pts(you);
      const clsPts = pts(cls);
      const youCurve = monotone(youPts);
      const clsCurve = monotone(clsPts);
      const cx = (M.x0 + M.x1) / 2;
      const cy = (M.y0 + M.y1) / 2;
      const floorV = cy - M.y0; // the "0" line, as height above the centre (negative)

      /**
       * 3D → screen. (u, v, w) = right, up, towards-you, in px around the chart's centre.
       * yaw turns around the vertical axis, pitch tilts the floor towards the viewer,
       * persp 1 = full perspective, 0 = flat. At yaw = pitch = 0, persp = 0 and w = 0
       * this is the identity: every point lands on its real chart pixel.
       */
      const project = (u: number, v: number, w: number, yaw: number, pitch: number, persp: number): Pt => {
        const u1 = u * Math.cos(yaw) + w * Math.sin(yaw);
        const w1 = -u * Math.sin(yaw) + w * Math.cos(yaw);
        const v2 = v * Math.cos(pitch) - w1 * Math.sin(pitch);
        const w2 = v * Math.sin(pitch) + w1 * Math.cos(pitch);
        // perspective, plus a slight zoom-out while in 3D so the whole cloth fits the box
        const s = lerp(1, (1500 / (1500 - w2)) * 0.8, persp);
        return { x: cx + u1 * s, y: cy - v2 * s + 8 * persp };
      };

      /** Path through the points (the caller strokes or fills it). */
      const trace = (pts: Pt[]) => {
        pts.forEach((p, i) => {
          if (i) ctx.lineTo(p.x, p.y);
          else ctx.moveTo(p.x, p.y);
        });
      };

      const t0 = performance.now();
      const onResize = () => finish();
      window.addEventListener("resize", onResize, { once: true });

      const frame = (now: number) => {
        const t = clamp((now - t0) / DURATION);
        const sec = (now - t0) / 1000;
        const rise = easeOut(clamp(t / 0.32));
        const flat = easeInOut(clamp((t - 0.5) / 0.44));
        const yaw = lerp(-0.5 + 0.16 * easeInOut(clamp(t / 0.5)), 0, flat);
        const pitch = lerp(0.92, 0, flat);
        const persp = 1 - flat;
        const depth = 130 * (1 - flat);
        const ripple = 16 * (1 - flat) * (1 - 0.55 * clamp(t / 0.5));
        const P = (u: number, v: number, w: number) => project(u, v, w, yaw, pitch, persp);

        ctx.clearRect(0, 0, M.w, M.h);

        // floor and gridlines (the gridlines stand on the back wall, then become the chart's own)
        ctx.lineWidth = 1;
        ctx.setLineDash([2, 6]);
        ctx.strokeStyle = ink.grid;
        ctx.globalAlpha = 0.9;
        for (const gy of M.grid) {
          const v = cy - gy;
          const a = P(M.x0 - cx, v, -depth * 1.1);
          const b = P(M.x1 - cx, v, -depth * 1.1);
          ctx.beginPath();
          ctx.moveTo(a.x, a.y);
          ctx.lineTo(b.x, b.y);
          ctx.stroke();
        }
        ctx.setLineDash([]);

        // a ribbon of cloth: K slices across its depth, rippling, shaded by its slope
        const ribbon = (curve: Pt[], base: [number, number, number], z: number, alpha: number, phase: number) => {
          if (curve.length < 2) return;
          const K = 7;
          const grid: Pt[][] = [];
          const vs: number[][] = [];
          for (let j = 0; j <= K; j++) {
            const w = z + depth * (j / K - 0.5);
            const row: Pt[] = [];
            const vrow: number[] = [];
            curve.forEach((p, i) => {
              const target = cy - p.y;
              const v = lerp(floorV, target, rise) + ripple * Math.sin(i * 0.2 + j * 0.85 - sec * 3.1 + phase) * (0.4 + j / K);
              vrow.push(v);
              row.push(P(p.x - cx, v, w));
            });
            grid.push(row);
            vs.push(vrow);
          }
          // once the cloth has faded, keep the geometry (its front edge is the line) but skip painting it
          if (alpha > 0.01) {
            const back = grid[0]!;
            const front = grid[K]!;
            const shade = (f: number) => `rgb(${base.map((c) => Math.min(255, Math.round(c * f))).join(",")})`;

            // one smooth surface: shaded along its length by how steeply the cloth rises or
            // falls there (light catches the slopes), plus a soft glint that travels across
            const x0 = front[0]!.x;
            const span = Math.max(1, front[front.length - 1]!.x - x0);
            const g = ctx.createLinearGradient(x0, 0, x0 + span, 0);
            const glint = ((sec * 0.28 + phase * 0.2) % 1.4) - 0.2;
            const stepI = Math.max(1, Math.floor(curve.length / 28));
            let last = -1;
            for (let i = 0; i < curve.length; i += stepI) {
              const i2 = Math.min(curve.length - 1, i + 1);
              const slope = (vs[K]![i2]! - vs[K]![i]!) / Math.max(1, curve[i2]!.x - curve[i]!.x);
              const pos = clamp((front[i]!.x - x0) / span);
              if (pos <= last) continue;
              last = pos;
              const shine = 0.32 * Math.exp(-((i / curve.length - glint) ** 2) / 0.006);
              g.addColorStop(pos, shade(clamp(0.82 + slope * 0.8, 0.55, 1.08) + shine));
            }
            ctx.globalAlpha = alpha;
            ctx.fillStyle = g;
            ctx.beginPath();
            trace(back);
            for (let i = front.length - 1; i >= 0; i--) ctx.lineTo(front[i]!.x, front[i]!.y);
            ctx.closePath();
            ctx.fill();

            // the weave: fine threads running the length of the cloth
            ctx.lineWidth = 1;
            ctx.strokeStyle = shade(1.35);
            for (let j = 1; j < K; j++) {
              ctx.globalAlpha = alpha * 0.22;
              ctx.beginPath();
              trace(grid[j]!);
              ctx.stroke();
            }
            // a darker back hem and a bright front hem give it thickness
            ctx.globalAlpha = alpha * 0.6;
            ctx.strokeStyle = shade(0.6);
            ctx.beginPath();
            trace(back);
            ctx.stroke();
            ctx.globalAlpha = alpha;
            ctx.lineWidth = 2;
            ctx.strokeStyle = shade(1.3);
            ctx.beginPath();
            trace(front);
            ctx.stroke();
          }
          return grid[K]!; // the front edge: this is what becomes the line
        };

        const sheet = 1 - clamp((t - 0.78) / 0.16); // the cloth fades as it folds into a line
        const clsEdge = ribbon(clsCurve, clsRGB, -70 * (1 - flat), 0.5 * sheet, 1.3);
        const youEdge = ribbon(youCurve, youRGB, 45 * (1 - flat), 0.88 * sheet, 0);

        const line = (edge: Pt[] | undefined, color: string, width: number, dash: number[], a: number) => {
          if (!edge || a <= 0.01) return;
          ctx.globalAlpha = a;
          ctx.strokeStyle = color;
          ctx.lineWidth = width;
          ctx.setLineDash(dash);
          ctx.beginPath();
          trace(edge);
          ctx.stroke();
          ctx.setLineDash([]);
        };
        const lineIn = clamp((t - 0.6) / 0.3);
        // the area under your line, as on the chart
        if (youEdge && lineIn > 0) {
          const g = ctx.createLinearGradient(0, M.y1, 0, M.y0);
          g.addColorStop(0, `rgba(${youRGB.join(",")},0.12)`);
          g.addColorStop(1, `rgba(${youRGB.join(",")},0)`);
          ctx.globalAlpha = lineIn * flat;
          ctx.fillStyle = g;
          ctx.beginPath();
          trace(youEdge);
          ctx.lineTo(youEdge[youEdge.length - 1]!.x, M.y0);
          ctx.lineTo(youEdge[0]!.x, M.y0);
          ctx.closePath();
          ctx.fill();
        }
        line(clsEdge, ink.cls, 1.75, [5, 5], lineIn);
        line(youEdge, ink.you, 2.5, [], Math.max(lineIn, 0.35 * rise));

        // the score dots drop onto your line at the end
        const dotIn = clamp((t - 0.84) / 0.14);
        if (dotIn > 0) {
          let k = 0;
          you.forEach((v, i) => {
            if (v == null) return;
            const p = P(M.xs[i]! - cx, cy - M.yOf(v), 0);
            ctx.globalAlpha = dotIn;
            ctx.beginPath();
            ctx.arc(p.x, p.y, 5 * easeOut(dotIn), 0, Math.PI * 2);
            ctx.fillStyle = ink.dots[k] ?? ink.you;
            ctx.fill();
            ctx.lineWidth = 2;
            ctx.strokeStyle = ink.paper;
            ctx.stroke();
            k++;
          });
        }

        // name tags on the ribbons while they're in 3D, so it's clear which is which
        const tagA = rise * (1 - clamp((t - 0.55) / 0.2));
        if (tagA > 0.01) {
          ctx.font = `600 14px ${font}`;
          ctx.textAlign = "left";
          const tag = (edge: Pt[] | undefined, text: string, color: string, lift: number) => {
            if (!edge) return;
            const p = edge[0]!;
            ctx.globalAlpha = tagA;
            ctx.fillStyle = color;
            ctx.fillText(text, Math.max(6, p.x - 8), Math.max(16, p.y - lift));
          };
          tag(youEdge, "You", ink.you, 14);
          tag(clsEdge, "Class average", ink.text, 40);
        }
        ctx.globalAlpha = 1;

        if (bar.current) bar.current.style.transform = `scaleX(${t})`;
        if (t >= 1) {
          window.removeEventListener("resize", onResize);
          return finish();
        }
        raf = requestAnimationFrame(frame);
      };
      raf = requestAnimationFrame(frame);
    };

    raf = requestAnimationFrame(wait);
    return () => {
      finished = true;
      cancelAnimationFrame(raf);
    };
  }, [host, bar, you, cls, dotColors, maxMark]);

  return <canvas ref={cv} aria-hidden className="pointer-events-none absolute inset-0 size-full" />;
}

import type { Engine, Scene } from "./engine";

/**
 * Pixel sand: a falling-sand cellular automaton.
 *
 * Every grain follows two local rules each tick:
 *   - if the square below is empty, fall into it
 *   - otherwise slide diagonally down-left or down-right if one is free
 * Dunes, slopes and avalanches emerge from those rules alone.
 *
 * Two pour spouts wander along the top; colour changes every few hundred grains,
 * so the piles get strata. When the piles fill the bottom of the screen the
 * pour stops, the sand rests, then the floor opens and it drains away.
 *
 * The grid is scanned bottom-up, so a grain that moved down this tick is never
 * moved twice; the left/right scan order flips every tick so slopes don't lean.
 */
const TICK_MS = 28;
const BAND = 260; // grains per colour band
const FULL_SHARE = 0.17; // stop pouring when this much of the screen is sand
const REST_MS = 3500;

type Phase = "pour" | "rest" | "drain";

export function sand(): Scene {
  let grid = new Uint8Array(0); // 0 empty, else colour index + 1
  let count = 0;
  let spawned = 0;
  let band0 = 0;
  let acc = 0;
  let ticks = 0;
  let phase: Phase = "pour";
  let phaseStart = 0;
  let dirty = true;

  function tick(e: Engine, t: number) {
    const { cols, rows } = e;
    ticks++;

    if (phase === "pour") {
      for (let k = 0; k < 2; k++) {
        const centre = 0.5 + 0.38 * Math.sin(t / (6500 + k * 2300) + k * 2.1);
        if (e.rand() < 0.15) continue;
        const x = Math.min(cols - 1, Math.max(0, Math.round(centre * cols + (e.rand() * 3 - 1))));
        if (!grid[x]) {
          grid[x] = 1 + ((band0 + Math.floor(spawned / BAND) + k) % 3);
          count++;
          spawned++;
        }
      }
      if (count > cols * rows * FULL_SHARE) {
        phase = "rest";
        phaseStart = t;
      }
    } else if (phase === "rest" && t - phaseStart > REST_MS) {
      phase = "drain";
    } else if (phase === "drain") {
      const floor = (rows - 1) * cols;
      for (let x = 0; x < cols; x++) {
        if (grid[floor + x] && e.rand() < 0.4) {
          grid[floor + x] = 0;
          count--;
        }
      }
      if (count <= 0) {
        count = 0;
        spawned = 0;
        band0 = (band0 + 1) % 3;
        phase = "pour";
      }
    }

    const flip = ticks % 2 === 0;
    for (let y = rows - 2; y >= 0; y--) {
      const row = y * cols;
      for (let k = 0; k < cols; k++) {
        const x = flip ? k : cols - 1 - k;
        const i = row + x;
        const v = grid[i];
        if (!v) continue;
        const below = i + cols;
        if (!grid[below]) {
          grid[below] = v;
          grid[i] = 0;
          continue;
        }
        const d = e.rand() < 0.5 ? -1 : 1;
        for (const dir of [d, -d]) {
          const nx = x + dir;
          if (nx < 0 || nx >= cols || grid[below + dir]) continue;
          grid[below + dir] = v;
          grid[i] = 0;
          break;
        }
      }
    }
    dirty = true;
  }

  function redraw(e: Engine) {
    const ctx = e.layer;
    ctx.clearRect(0, 0, e.W, e.H);
    ctx.globalAlpha = e.dark ? 0.6 : 0.5;
    for (let c = 1; c <= 3; c++) {
      ctx.fillStyle = e.colors[c - 1] ?? "#000";
      for (let i = 0; i < grid.length; i++) if (grid[i] === c) e.cell(ctx, i % e.cols, (i / e.cols) | 0);
    }
    ctx.globalAlpha = 1;
    dirty = false;
  }

  return {
    reset(e) {
      grid = new Uint8Array(e.cols * e.rows);
      count = 0;
      spawned = 0;
      acc = 0;
      phase = "pour";
      dirty = true;
    },
    step(e, dt, t) {
      acc += dt;
      let n = 0;
      while (acc >= TICK_MS && n < 3) {
        acc -= TICK_MS;
        tick(e, t);
        n++;
      }
      if (n === 3) acc = 0; // fell behind (slow device): drop the backlog instead of spiralling
      if (dirty) redraw(e);
    },
  };
}

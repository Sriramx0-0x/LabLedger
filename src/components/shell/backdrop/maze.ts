import type { Engine, Scene } from "./engine";

/**
 * Maze + pathfinder, on a loop:
 *
 *  1. carve   randomised depth-first search ("recursive backtracker"): tunnel to a
 *             random unvisited neighbour; when stuck, back up the stack. Gives a
 *             perfect maze (exactly one route between any two cells).
 *  2. solve   breadth-first search from the top-left cell. BFS explores in rings of
 *             equal distance, so the first time it reaches the exit it has found
 *             the SHORTEST path. Each cell remembers which cell reached it (parent).
 *  3. trace   follow the parents back from the exit and light that path.
 *  4. hold, fade, start a new maze.
 *
 * Maze cell (i, j) sits on grid square (2i+1, 2j+1); the squares between two
 * cells are the walls, which become corridor when carved. Everything is drawn
 * once onto the persistent `layer` canvas, so a frame only draws what changed.
 */
// 1.5x slower than the first version (user, 2026-12-11): calmer behind the page
const CARVE_MS = 13500;
const SOLVE_MS = 8000;
const TRACE_MS = 2700;
const HOLD_MS = 5000;
const FADE_MS = 1600;

type Phase = "carve" | "solve" | "trace" | "hold" | "fade" | "idle";

export function maze(): Scene {
  let mw = 0;
  let mh = 0;
  let N = 0;
  let seen = new Uint8Array(0);
  let parent = new Int32Array(0);
  let stack = new Int32Array(0);
  let sp = 0;
  let queue = new Int32Array(0);
  let qh = 0;
  let qt = 0;
  let path: [number, number][] = [];
  let traced = 0;
  let phase: Phase = "idle";
  let budget = 0;
  let phaseStart = 0;
  let goal = 0;

  const sx = (c: number) => 1 + 2 * (c % mw);
  const sy = (c: number) => 1 + 2 * ((c / mw) | 0);
  // open[c] bit 1: east wall carved, bit 2: south wall carved
  let open = new Uint8Array(0);

  function paint(e: Engine, color: number, alpha: number, x: number, y: number) {
    e.layer.fillStyle = e.colors[color] ?? "#000";
    e.layer.globalAlpha = alpha;
    e.cell(e.layer, x, y);
    e.layer.globalAlpha = 1;
  }
  /** paint cell b and the wall square between a and b */
  function link(e: Engine, a: number, b: number, color: number, alpha: number) {
    paint(e, color, alpha, (sx(a) + sx(b)) / 2, (sy(a) + sy(b)) / 2);
    paint(e, color, alpha, sx(b), sy(b));
  }
  function neighbours(c: number) {
    const x = c % mw;
    const y = (c / mw) | 0;
    const out: number[] = [];
    if (x > 0) out.push(c - 1);
    if (x < mw - 1) out.push(c + 1);
    if (y > 0) out.push(c - mw);
    if (y < mh - 1) out.push(c + mw);
    return out;
  }
  function isOpen(a: number, b: number) {
    const lo = Math.min(a, b);
    const hi = Math.max(a, b);
    return hi - lo === 1 ? (open[lo] as number) & 1 : (open[lo] as number) & 2;
  }
  function carveWall(a: number, b: number) {
    const lo = Math.min(a, b);
    const hi = Math.max(a, b);
    open[lo] = (open[lo] as number) | (hi - lo === 1 ? 1 : 2);
  }

  function to(p: Phase, t: number) {
    phase = p;
    phaseStart = t;
    budget = 0;
  }

  /** one step of the depth-first carve; returns false when the maze is complete */
  function carveStep(e: Engine) {
    while (sp > 0) {
      const top = stack[sp - 1] as number;
      const options = neighbours(top).filter((n) => !seen[n]);
      if (options.length === 0) {
        sp--; // dead end: backtrack
        continue;
      }
      const next = options[(e.rand() * options.length) | 0] as number;
      seen[next] = 1;
      carveWall(top, next);
      link(e, top, next, 0, e.dark ? 0.16 : 0.14);
      stack[sp++] = next;
      return true;
    }
    return false;
  }

  /** one step of the breadth-first search; returns false once the exit is reached */
  function solveStep(e: Engine) {
    if (qh >= qt) return false;
    const c = queue[qh++] as number;
    if (c === goal) return false;
    for (const n of neighbours(c)) {
      if (parent[n] !== -1 || !isOpen(c, n)) continue;
      parent[n] = c;
      queue[qt++] = n;
      link(e, c, n, 1, e.dark ? 0.3 : 0.24);
    }
    return true;
  }

  function buildPath() {
    path = [];
    let c = goal;
    path.push([sx(c), sy(c)]);
    while (c !== 0 && parent[c] !== -1 && parent[c] !== c) {
      const p = parent[c] as number;
      path.push([(sx(c) + sx(p)) / 2, (sy(c) + sy(p)) / 2], [sx(p), sy(p)]);
      c = p;
    }
    path.reverse();
    traced = 0;
  }

  const scene: Scene = {
    reset(e, t) {
      mw = Math.floor((e.cols - 1) / 2);
      mh = Math.floor((e.rows - 1) / 2);
      N = mw * mh;
      if (mw < 2 || mh < 2) {
        phase = "idle";
        return;
      }
      seen = new Uint8Array(N);
      open = new Uint8Array(N);
      parent = new Int32Array(N);
      stack = new Int32Array(N);
      queue = new Int32Array(N);
      goal = N - 1;
      const start = (e.rand() * N) | 0;
      seen[start] = 1;
      stack[0] = start;
      sp = 1;
      paint(e, 0, e.dark ? 0.16 : 0.14, sx(start), sy(start));
      to("carve", t);
    },

    step(e, dt, t) {
      switch (phase) {
        case "carve": {
          budget += (dt * N) / CARVE_MS;
          while (budget >= 1) {
            budget--;
            if (!carveStep(e)) {
              parent.fill(-1);
              parent[0] = 0;
              queue[0] = 0;
              qh = 0;
              qt = 1;
              paint(e, 1, e.dark ? 0.3 : 0.24, sx(0), sy(0));
              to("solve", t);
              break;
            }
          }
          break;
        }
        case "solve": {
          budget += (dt * N) / SOLVE_MS;
          while (budget >= 1) {
            budget--;
            if (!solveStep(e)) {
              buildPath();
              to("trace", t);
              break;
            }
          }
          break;
        }
        case "trace": {
          budget += (dt * path.length) / TRACE_MS;
          while (budget >= 1 && traced < path.length) {
            budget--;
            const [x, y] = path[traced++] as [number, number];
            paint(e, 2, e.dark ? 0.95 : 0.85, x, y);
          }
          if (traced >= path.length) to("hold", t);
          break;
        }
        case "hold":
          if (t - phaseStart > HOLD_MS) to("fade", t);
          break;
        case "fade": {
          // erase a little each frame: an exponential fade on the persistent layer
          e.layer.save();
          e.layer.globalCompositeOperation = "destination-out";
          e.layer.globalAlpha = Math.min(1, (dt / FADE_MS) * 4);
          e.layer.fillRect(0, 0, e.W, e.H);
          e.layer.restore();
          if (t - phaseStart > FADE_MS) {
            e.layer.clearRect(0, 0, e.W, e.H);
            scene.reset(e, t);
          }
          break;
        }
        default:
          break;
      }
    },

    draw(e, t) {
      const ctx = e.live;
      if (phase === "carve" && sp > 0) {
        // the digging head
        ctx.fillStyle = e.colors[2] ?? "#000";
        const top = stack[sp - 1] as number;
        e.cell(ctx, sx(top), sy(top));
      }
      if (phase === "solve" || phase === "trace" || phase === "hold") {
        // start and exit markers, gently breathing
        const b = 0.65 + 0.35 * Math.sin(t / 300);
        ctx.fillStyle = e.colors[2] ?? "#000";
        ctx.globalAlpha = b;
        e.cell(ctx, sx(0), sy(0));
        e.cell(ctx, sx(goal), sy(goal));
        ctx.globalAlpha = 1;
      }
    },
  };
  return scene;
}

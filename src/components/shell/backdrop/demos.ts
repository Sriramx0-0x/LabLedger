/**
 * What the figures on the desk (figures.ts) are doing at a moment in time: plain functions of t, in seconds.
 * Each returns numbers for the shader, four at a time.
 */
type V3 = [number, number, number];
export type Spin = [yaw: number, tilt: number];
/** The mouse on a figure: where (about -1.4 to 1.4, up is plus), how much it is in charge (0 to 1), seconds since it moved. */
export type Hand = [x: number, y: number, hold: number, still: number];
const NONE: Hand = [0, 0, 0, 0];
const mix = (a: number, b: number, k: number) => a + (b - a) * k;
/** Sliding across a figure runs its clock from 0 to `span` seconds. */
export const slide = (t: number, [x, , hold]: Hand, span: number) => mix(t, clamp((x + 1.25) / 2.5) * span, hold);
/** From the page to the figure's own directions: the same as `turn` in figures.ts. */
function turn([x, y, z]: V3, tilt: number, yaw: number): V3 {
  const [c, s, C, S] = [Math.cos(tilt), Math.sin(tilt), Math.cos(yaw), Math.sin(yaw)];
  const [up, out] = [c * y + s * z, c * z - s * y];
  return [C * x + S * out, up, C * out - S * x];
}
const clamp = (x: number) => Math.min(1, Math.max(0, x));
const ease = (x: number) => clamp(x) ** 2 * (3 - 2 * clamp(x));

/* ── data ── */
const START = [5, 2, 8, 4, 7, 1, 6, 3];
const SORT = (() => {
  const a = [...START];
  const steps: { order: number[]; at: number; swap: boolean }[] = [];
  for (let end = a.length - 1; end > 0; end--)
    for (let j = 0; j < end; j++) {
      const [x = 0, y = 0] = [a[j], a[j + 1]];
      steps.push({ order: [...a], at: j, swap: x > y });
      if (x > y) [a[j], a[j + 1]] = [y, x];
    }
  steps.push({ order: a, at: -9, swap: false });
  return steps;
})();
/** x, height, z, light for each bar. */
export function bars(t: number): number[] {
  const u = (t / 0.62) % (SORT.length + 6); // rests for a moment once sorted
  const step = SORT[Math.min(Math.floor(u), SORT.length - 1)] as (typeof SORT)[number];
  const f = ease((u % 1) * 1.25);
  return step.order.flatMap((value, i) => {
    const side = i === step.at ? 1 : i === step.at + 1 ? -1 : 0;
    const moved = step.swap ? side * f : 0;
    return [(i - 3.5 + moved) * 0.38, value * 0.2, step.swap ? side * 0.34 * Math.sin(Math.PI * f) : 0, side ? 1 : 0];
  });
}

/* ── maths ── (the same surface as `loss` in figures.ts) */
export const loss = (x: number, z: number) => 0.62 * Math.cos(1.9 * x + 0.5) * Math.cos(1.7 * z - 0.4) + 0.16 * (x * x + z * z) - 0.35;
/** Let go at x, z: where the ball is after each 1/26 s. */
function roll(x: number, z: number, steps: number) {
  let [vx, vz] = [0, 0];
  return Array.from({ length: steps }, (): V3 => {
    const e = 0.01;
    vx = vx * 0.93 - ((loss(x + e, z) - loss(x - e, z)) / (2 * e)) * 0.006;
    vz = vz * 0.93 - ((loss(x, z + e) - loss(x, z - e)) / (2 * e)) * 0.006;
    x += vx;
    z += vz;
    return [x, loss(x, z), z];
  });
}
const PATHS = [
  [-0.35, 0.3],
  [1.3, -1.2],
  [-1.3, 1.25],
  [0.1, 1.3],
].map(([x = 0, z = 0]) => roll(x, z, 140));
/** Where the ball is: x, height, z. Under the mouse while it moves, and let go once it rests. */
export function descent(t: number, spin: Spin = [0, 0], [hx, hy, hold, still] = NONE): number[] {
  const path = PATHS[Math.floor(t / 7) % PATHS.length] as V3[];
  const [x, y, z] = path[Math.min(path.length - 1, Math.max(0, Math.floor((t % 7) * 26 - 12)))] as V3;
  if (hold < 0.01) return [x, y, z, 0];
  const [tilt, yaw] = [0.62 + spin[1], (t - still) * 0.16 + spin[0]];
  const [o, d] = [turn([hx, hy, 3], tilt, yaw), turn([0, 0, -1], tilt, yaw)];
  let far = 1.2; // follow the line of sight down to the hill
  while (far < 5 && o[1] + d[1] * far > loss(o[0] + d[0] * far, o[2] + d[2] * far)) far += 0.03;
  const edge = (n: number) => Math.min(1.35, Math.max(-1.35, n));
  const fall = roll(edge(o[0] + d[0] * far), edge(o[2] + d[2] * far), 1 + Math.min(140, Math.max(0, Math.floor((still - 0.35) * 26))));
  const [hereX, , hereZ] = fall.at(-1) as V3;
  const [px, pz] = [mix(x, hereX, hold), mix(z, hereZ, hold)];
  return [px, loss(px, pz), pz, 0];
}

/* ── AI and CS: dots joined by lines ── */
type Graph = { dots: V3[]; lines: [number, number][] };
const column = (x: number, n: number): V3[] => Array.from({ length: n }, (_, i) => [x, ((n - 1) / 2 - i) * 0.72, (i % 2 ? 1 : -1) * 0.22]);
const NET: Graph = {
  dots: [...column(-1.15, 3), ...column(0, 4), ...column(1.15, 2)],
  lines: [0, 1, 2]
    .flatMap((a) => [3, 4, 5, 6].map((b): [number, number] => [a, b]))
    .concat([3, 4, 5, 6].flatMap((a) => [7, 8].map((b): [number, number] => [a, b]))),
};
const TREE: Graph = {
  dots: [
    [0, 1.1, 0],
    [-0.78, 0.1, 0.12],
    [0.78, 0.1, -0.12],
    [-1.2, -0.9, 0.3],
    [-0.38, -0.9, -0.3],
    [0.38, -0.9, 0.3],
    [1.2, -0.9, -0.3],
  ],
  lines: [
    [0, 1],
    [0, 2],
    [1, 3],
    [1, 4],
    [2, 5],
    [2, 6],
  ],
};
/**
 * Turned about the upright axis. For each dot: x, y and depth on the page, and how lit it is. Then for each line its two
 * ends, and for each line how far along it the signal is (below 0: none).
 */
function place(
  { dots, lines }: Graph,
  yaw: number,
  light: (dot: number) => number,
  signal: (line: number, a: number, b: number) => number,
) {
  const [c, s] = [Math.cos(yaw), Math.sin(yaw)];
  const at = dots.map(([x, y, z]) => [x * c + z * s, y, z * c - x * s] as V3);
  return [
    ...at.flatMap((p, i) => [...p, light(i)]),
    ...lines.flatMap(([a, b]) => [...(at[a] as V3).slice(0, 2), ...(at[b] as V3).slice(0, 2)]),
    ...lines.flatMap(([a, b], i) => [signal(i, a, b), 0, 0, 0]),
  ];
}

/** Each pass lights another mix of inputs, then sweeps to the right. With the mouse on it: only the input beside the mouse. */
export function network(t: number, yaw = 0, [, hy, hold] = NONE) {
  const [pass, f] = [Math.floor(t / 3.2), t % 3.2];
  const mine = hold > 0.5 ? Math.min(2, Math.max(0, Math.round(1 - hy / 0.72))) : -1;
  const on = (i: number) => (mine < 0 ? ((pass * 7 + i * 5) % 3 ? 1 : 0) : i > 2 || i === mine ? 1 : 0);
  const glow = (from: number) => ease((f - from) / 0.25) * ease((from + 0.9 - f) / 0.5);
  return place(
    NET,
    0.45 * Math.sin(t * 0.3) + yaw,
    (i) => (i < 3 ? on(i) * glow(0) : i < 7 ? on(i) * glow(0.95) : (pass + i) % 2 ? glow(1.9) * 1.2 : 0),
    (_, a, b) => (on(a) && (b < 7 ? on(b) : (pass + b) % 2) ? (f - (a < 3 ? 0.3 : 1.25)) / 0.65 : -1),
  );
}

/** Root, child, leaf; another leaf each time, or the one under the mouse. */
export function tree(t: number, yaw = 0, [hx, , hold] = NONE) {
  const [lap, g] = [Math.floor(t / 4.4), t % 4.4];
  const leaf = hold > 0.5 ? 3 + Math.min(3, Math.max(0, Math.round(hx / 0.8 + 1.5))) : 3 + ((lap * 3) % 4);
  const path = [0, leaf < 5 ? 1 : 2, leaf];
  const fade = ease((4.2 - g) / 0.6);
  return place(
    TREE,
    0.4 * Math.sin(t * 0.24 + 1) + yaw,
    (i) => (path.includes(i) ? ease((g - path.indexOf(i) * 0.9) / 0.25) * fade : 0),
    (_, a, b) => (path.includes(a) && path.includes(b) ? (g - 0.25 - path.indexOf(a) * 0.9) / 0.6 : -1),
  );
}

/* ── k-means: 24 points, three centres that settle in the middle of their own group ── */
const POINTS = Array.from({ length: 24 }, (_, i): [number, number] => {
  const [x = 0, y = 0] = [
    [-0.8, 0.55],
    [0.85, 0.5],
    [0.05, -0.8],
  ][i % 3] as number[];
  const [far, turn] = [0.16 + 0.34 * ((i * 0.618) % 1), i * 2.4];
  return [x + far * Math.cos(turn) * 1.15, y + far * Math.sin(turn)];
});
const nearest = (p: number[], centres: number[][]) => {
  const far = centres.map((c) => Math.hypot((c[0] ?? 0) - (p[0] ?? 0), (c[1] ?? 0) - (p[1] ?? 0)));
  return far.indexOf(Math.min(...far));
};
const middle = (own: number[][], stay: number[]) =>
  own.length ? [0, 1].map((k) => own.reduce((sum, p) => sum + (p[k] ?? 0), 0) / own.length) : stay;
/** From two different bad starts: where the centres are after each round. */
const ROUNDS = [
  [0, 3, 6],
  [2, 5, 8],
].map((first) => {
  const rounds = [first.map((i) => POINTS[i] as number[])];
  for (let n = 0; n < 7; n++) {
    const last = rounds[n] as number[][];
    rounds.push(
      last.map((c, k) =>
        middle(
          POINTS.filter((p) => nearest(p, last) === k),
          c,
        ),
      ),
    );
  }
  return rounds;
});
export function kmeans(t: number, [hx, hy, hold] = NONE) {
  const rounds = ROUNDS[Math.floor(t / 12) % 2] as number[][][];
  const u = Math.max(0, (t % 12) / 1.3 - 0.8);
  const n = Math.min(rounds.length - 2, Math.floor(u));
  const [from, to] = [rounds[n] as number[][], rounds[n + 1] as number[][]];
  const f = ease((u - n) * 1.8);
  const centres = from.map((c, k) => {
    const [x = 0, y = 0] = c.map((v, i) => mix(v, to[k]?.[i] ?? v, f));
    const pull = hold * Math.exp(-2.2 * ((x - hx) ** 2 + (y - hy) ** 2)); // the mouse is a magnet: strongest on the nearest one
    return [mix(x, hx, pull), mix(y, hy, pull)];
  });
  const team = POINTS.map((p) => nearest(p, hold > 0.01 ? centres : from));
  const before = POINTS.map((p) => nearest(p, rounds[Math.max(0, n - 1)] as number[][]));
  return [
    ...POINTS.flatMap((p, i) => [...p, 0, team[i] === before[i] ? 0 : 1 - f]), // lit when it has just changed groups
    ...centres.flatMap((c) => [...c, 0, 1]),
    ...POINTS.flatMap((p, i) => [...p, ...(centres[team[i] ?? 0] as number[])]),
    ...POINTS.flatMap(() => [-1, 0, 0, 0]),
  ];
}

/* ── Tower of Hanoi: the real 15 moves for four discs ── */
const MOVES: [disc: number, to: number][] = [];
(function solve(n: number, from: number, to: number) {
  if (n < 0) return;
  solve(n - 1, from, 3 - from - to);
  MOVES.push([n, to]);
  solve(n - 1, 3 - from - to, to);
})(3, 0, 2);
/** x, height, radius, light for each disc, smallest first. Every other time the tower goes back. */
export function hanoi(t: number) {
  const [lap, u] = [Math.floor(t / 20), (t % 20) / 1.1 - 0.7];
  const pegs: number[][] = [[3, 2, 1, 0], [], []];
  const n = Math.min(MOVES.length, Math.max(0, Math.floor(u)));
  const lift = (disc: number) => {
    const peg = pegs.findIndex((p) => p.includes(disc));
    return [peg - 1, -0.7 + 0.2 * (pegs[peg]?.indexOf(disc) ?? 0)] as const;
  };
  const move = ([disc, to]: [number, number]) => {
    for (const p of pegs) if (p.at(-1) === disc) p.pop();
    pegs[to]?.push(disc);
  };
  for (const m of MOVES.slice(0, n)) move(m);
  const at = [0, 1, 2, 3].map(lift);
  const now = u > 0 ? MOVES[n] : undefined;
  if (now) move(now);
  const f = u - n;
  return at.flatMap(([x, y], disc) => {
    const moving = now?.[0] === disc;
    const [x2, y2] = moving ? lift(disc) : [x, y];
    const height = moving ? (f < 0.5 ? y + (0.62 - y) * ease(f / 0.36) : y2 + (0.62 - y2) * (1 - ease((f - 0.64) / 0.36))) : y;
    const across = x + (x2 - x) * (moving ? ease((f - 0.3) / 0.4) : 0);
    return [across * 0.96 * (lap % 2 ? -1 : 1), height, 0.24 + 0.075 * disc, moving ? 1 : 0];
  });
}

/* ── a Galton board: six rows of pegs, so 64 ways down. Every way is taken exactly once, which gives the exact bell ── */
export const BINS = 7;
const FALLING = 7;
const DROP = 0.3; // seconds between two balls
export function galton(t: number) {
  const g = t % 25;
  const bins = Array<number>(BINS).fill(0);
  const falling: number[][] = [];
  for (let j = 0; j < 64; j++) {
    const row = (g - j * DROP) / 0.2; // how many rows of pegs it has passed
    if (row < 0) break;
    const way = (j * 37 + 11) % 64;
    const rights = (rows: number) => Array.from({ length: rows }, (_, i) => (way >> i) & 1).reduce((a, b) => a + b, 0);
    if (row > 8) bins[rights(6)] = (bins[rights(6)] ?? 0) + 1;
    else {
      const [done, f] = [Math.min(6, Math.floor(row)), row % 1];
      const x = (rows: number) => (rights(rows) - rows / 2) * 0.34;
      falling.push([x(done) + (x(Math.min(6, done + 1)) - x(done)) * f, 1.24 - row * 0.17 - (row > 6 ? (row - 6) ** 2 * 0.12 : 0), 0, 1]);
    }
  }
  const left = 1 - ease((g - 24) / 0.9); // then the bins empty
  while (falling.length < FALLING) falling.push([0, -9, 0, 0]);
  return [...bins.flatMap((n) => [n * left, 0, 0, 0]), ...falling.slice(-FALLING).flat()];
}

/* ── the internet: messages leaving Mysuru ── */
const CITIES = [
  [1.4, 103.8], // Singapore
  [50.1, 8.7], // Frankfurt
  [35.7, 139.7], // Tokyo
  [-1.3, 36.8], // Nairobi
  [-33.9, 151.2], // Sydney
  [51.5, -0.1], // London
].map(([lat = 0, lon = 0]) => onGlobe(lat, lon));
const HOME = onGlobe(12.3, 76.6);
function onGlobe(lat: number, lon: number): V3 {
  const [a, b] = [(lat * Math.PI) / 180, (lon * Math.PI) / 180];
  return [Math.cos(a) * Math.sin(b), Math.sin(a), Math.cos(a) * Math.cos(b)];
}
/** Three messages under way: from, how far (0 to 2: out, then the trail follows), to. To the place under the mouse, if it is on one. */
export function routes(t: number, spin: Spin = [0, 0], [hx, hy, hold] = NONE) {
  const front = 1.32 - hx * hx - hy * hy;
  const place = hold > 0.5 && front > 0 && turn([hx, hy, Math.sqrt(front)], 0.3 + spin[1], 0.62 + t * 0.075 + spin[0]);
  return [0, 1, 2].flatMap((i) => {
    const u = t / 3.6 + i / 3;
    const [from, to] = [HOME, place ? (place.map((n) => n / 1.149) as V3) : (CITIES[(Math.floor(u) * 3 + i * 2) % CITIES.length] as V3)];
    return [...from, (u % 1) * 2, ...to, 0];
  });
}

/**
 * What the figures on the desk (figures.ts) are doing at a moment in time: plain functions of t, in seconds.
 * Each returns numbers for the shader, four at a time.
 */
type V3 = [number, number, number];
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
const PATHS = [
  [-0.35, 0.3],
  [1.3, -1.2],
  [-1.3, 1.25],
  [0.1, 1.3],
].map(([x = 0, z = 0]) => {
  let [vx, vz] = [0, 0];
  return Array.from({ length: 140 }, (): V3 => {
    const e = 0.01;
    vx = vx * 0.93 - ((loss(x + e, z) - loss(x - e, z)) / (2 * e)) * 0.006;
    vz = vz * 0.93 - ((loss(x, z + e) - loss(x, z - e)) / (2 * e)) * 0.006;
    x += vx;
    z += vz;
    return [x, loss(x, z), z];
  });
});
/** Where the ball is: x, height, z. */
export function descent(t: number): number[] {
  const path = PATHS[Math.floor(t / 7) % PATHS.length] as V3[];
  return [...(path[Math.min(path.length - 1, Math.max(0, Math.floor((t % 7) * 26 - 12)))] as V3), 0];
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

/** Each pass lights another mix of inputs, then sweeps to the right. */
export function network(t: number, yaw = 0) {
  const [pass, f] = [Math.floor(t / 3.2), t % 3.2];
  const on = (i: number) => ((pass * 7 + i * 5) % 3 ? 1 : 0);
  const glow = (from: number) => ease((f - from) / 0.25) * ease((from + 0.9 - f) / 0.5);
  return place(
    NET,
    0.45 * Math.sin(t * 0.3) + yaw,
    (i) => (i < 3 ? on(i) * glow(0) : i < 7 ? on(i) * glow(0.95) : (pass + i) % 2 ? glow(1.9) * 1.2 : 0),
    (_, a, b) => (on(a) && (b < 7 ? on(b) : (pass + b) % 2) ? (f - (a < 3 ? 0.3 : 1.25)) / 0.65 : -1),
  );
}

/** Root, child, leaf; another leaf each time. */
export function tree(t: number, yaw = 0) {
  const [lap, g] = [Math.floor(t / 4.4), t % 4.4];
  const leaf = 3 + ((lap * 3) % 4);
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
export function kmeans(t: number) {
  const rounds = ROUNDS[Math.floor(t / 12) % 2] as number[][][];
  const u = Math.max(0, (t % 12) / 1.3 - 0.8);
  const n = Math.min(rounds.length - 2, Math.floor(u));
  const [from, to] = [rounds[n] as number[][], rounds[n + 1] as number[][]];
  const f = ease((u - n) * 1.8);
  const centres = from.map((c, k) => c.map((x, i) => x + ((to[k]?.[i] ?? x) - x) * f));
  const team = POINTS.map((p) => nearest(p, from));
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
/** Three messages under way: from, how far (0 to 2: out, then the trail follows), to. */
export function routes(t: number) {
  return [0, 1, 2].flatMap((i) => {
    const u = t / 3.6 + i / 3;
    const [from, to] = [HOME, CITIES[(Math.floor(u) * 3 + i * 2) % CITIES.length] as V3];
    return [...from, (u % 1) * 2, ...to, 0];
  });
}

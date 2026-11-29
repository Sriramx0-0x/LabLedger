/**
 * Doodle wallpaper generator.
 *
 * A library of hand-drawn icons (all drawn in a 48×48 box, black outline only),
 * scattered onto seamless tiles with a seeded RNG, so the same seed always gives
 * the same wallpaper. Three depth planes (near / mid / far) use different seeds,
 * tile sizes and scales so the repeat is never obvious.
 */

/* ---------------------------------------------------------------- library */
export const DOODLES: Record<string, string> = {
  // computing
  laptop: "M8 10h32v20H8zM4 34h40l-3 5H7zM12 15l4 3-4 3M19 22h8M20 36h8",
  terminal: "M4 6h40v34H4zM4 13h40M8 9.5h.1M12 9.5h.1M16 9.5h.1M9 20l6 5-6 5M18 31h10",
  floppy: "M6 6h30l6 6v30H6zM14 6v10h18V6M27 8v6M12 26h24v16H12zM16 32h16M16 37h12",
  usb: "M16 18h16v26H16zM19 6h10v12H19zM22 10h1M25 10h1M20 30h8",
  wifi: "M6 18a26 26 0 0 1 36 0M12 25a17 17 0 0 1 24 0M18 32a8 8 0 0 1 12 0M24 39h.1",
  mouse: "M14 18a10 10 0 0 1 20 0v12a10 10 0 0 1-20 0zM24 8v10M14 20h20M24 8c0-6 10-6 10-2",
  gamepad:
    "M12 14h24a10 10 0 0 1 10 12l-2 8a6 6 0 0 1-10 2l-4-4H18l-4 4a6 6 0 0 1-10-2l-2-8a10 10 0 0 1 10-12zM12 20v8M8 24h8M32 22h.1M37 26h.1",
  angle: "M14 12L4 24l10 12M34 12l10 12-10 12M28 8L20 40",
  hash: "M18 6l-4 36M32 6l-4 36M6 16h36M4 32h36",
  bug: "M16 26a8 10 0 1 0 16 0a8 10 0 1 0-16 0M24 16v20M16 22H8M16 30H8M32 22h8M32 30h8M18 35l-5 5M30 35l5 5M20 17l-4-7M28 17l4-7",
  gear: "M20 4h8l1 6 5 2 5-4 6 6-4 5 2 5 6 1v8l-6 1-2 5 4 5-6 6-5-4-5 2-1 6h-8l-1-6-5-2-5 4-6-6 4-5-2-5-6-1v-8l6-1 2-5-4-5 6-6 5 4 5-2zM18 24a6 6 0 1 0 12 0a6 6 0 1 0-12 0",
  chip: "M12 12h24v24H12zM18 18h12v12H18zM16 6v6M24 6v6M32 6v6M16 36v6M24 36v6M32 36v6M6 16h6M6 24h6M6 32h6M36 16h6M36 24h6M36 32h6",
  resistor: "M0 24h10l3-6 5 12 5-12 5 12 5-12 3 6h12",
  andgate: "M10 10h14a14 14 0 0 1 0 28H10zM2 18h8M2 30h8M38 24h8",
  battery: "M4 14h36v20H4zM40 20h4v8h-4M10 20v8M16 20v8M22 20v8",
  // science lab
  beaker: "M12 6h22M14 6v4l-6 26q-1 6 5 6h20q6 0 5-6l-6-26V6M10 28h26M17 34h.1M26 31h.1M21 24h.1",
  rack: "M4 22h40v6H4zM8 28v12M40 28v12M12 6v26a3 3 0 0 0 6 0V6M22 10v22a3 3 0 0 0 6 0V10M32 4v28a3 3 0 0 0 6 0V4M12 22h6M22 24h6",
  microscope: "M20 4h6v4h-6zM21 8l-2 14h8l-2-14M23 22v6M10 42h28M16 42v-4h16v4M30 26a10 10 0 0 1-4 12M18 14l-7 4",
  dna: "M14 2c0 12 20 16 20 22S14 34 14 46M34 2c0 12-20 16-20 22s20 10 20 22M19 8h10M16 16h16M16 32h16M19 40h10",
  molecule:
    "M6 24a4 4 0 1 0 8 0a4 4 0 1 0-8 0M19 12a5 5 0 1 0 10 0a5 5 0 1 0-10 0M34 22a4 4 0 1 0 8 0a4 4 0 1 0-8 0M24 38a4 4 0 1 0 8 0a4 4 0 1 0-8 0M13 22l7-7M28 14l7 6M25 17l2 17",
  magnet: "M8 8h10v18a6 6 0 0 0 12 0V8h10v18a16 16 0 0 1-32 0zM8 16h10M30 16h10",
  magnifier: "M6 20a14 14 0 1 0 28 0a14 14 0 1 0-28 0M30 30l14 14M12 16a8 8 0 0 1 6-6",
  ecg: "M0 26h12l4-10 6 20 6-28 4 18h16",
  globe: "M4 24a20 20 0 1 0 40 0a20 20 0 1 0-40 0M4 24h40M24 4c-8 8-8 32 0 40M24 4c8 8 8 32 0 40M8 14h32M8 34h32",
  // maths
  pi: "M6 12q4-4 10-4h26M16 8v34M32 8v28q0 6 6 6",
  infinity: "M24 24c-6-8-18-8-18 0s12 8 18 0 18-8 18 0-12 8-18 0",
  parabola: "M24 4v40M4 34h40M8 8q16 52 32 0",
  sigma: "M38 6H10l14 18-14 18h28",
  protractor: "M4 36a20 20 0 0 1 40 0zM24 36V22M12 36a12 12 0 0 1 24 0M10 26l3 2M38 26l-3 2M24 16v3",
  dividers: "M24 2a3 3 0 1 0 .1 0M22 7L10 42M26 7l12 35M15 28q9 5 18 0M10 42l-1 4",
  linechart: "M6 4v38h38M10 34l8-10 8 6 10-16 6 4M36 14h-4M36 14v4",
  pie: "M22 8a18 18 0 1 0 18 18H22zM26 4v18h18A18 18 0 0 0 26 4z",
  bars: "M6 42h36M10 42V26h6v16M20 42V14h6v28M30 42V20h6v22",
  calculator: "M10 4h28v40H10zM14 8h20v8H14zM15 22h4M22 22h4M29 22h4M15 29h4M22 29h4M29 29h4M15 36h4M22 36h4M29 36h4",
  dice: "M8 8h32v32H8zM16 16h.1M32 16h.1M24 24h.1M16 32h.1M32 32h.1",
  // stationery
  pencil: "M4 40l4-12L32 4l8 8-24 24zM8 28l8 8M28 8l8 8M4 40l6-2-4-4M38 30c3 0 3 3 6 3M36 36c3 0 3 3 6 3",
  nib: "M24 2l12 18-12 24-12-24zM24 22v22M24 18h.1M16 14h16",
  inkpot: "M16 4h16v6H16zM14 10h20l6 8v20a4 4 0 0 1-4 4H12a4 4 0 0 1-4-4V18zM8 26h32M14 32q10 4 20 0",
  eraser: "M8 30l16-16 14 14-10 10H18zM16 22l14 14M10 42h30",
  sticky: "M6 6h36v28l-8 8H6zM34 42v-8h8M12 14h22M12 20h18M12 26h20",
  pin: "M18 4h12l-2 10 6 6H14l6-6zM24 20v22",
  scissors: "M8 38a5 5 0 1 0 10 0a5 5 0 1 0-10 0M30 38a5 5 0 1 0 10 0a5 5 0 1 0-10 0M16 34L34 4M32 34L14 4",
  clip: "M18 40V12a6 6 0 0 1 12 0v26a9 9 0 0 1-18 0V16",
  graded: "M8 4h24l8 8v32H8zM32 4v8h8M14 30l5-12 5 12M16 25h6M28 22h8M32 18v8",
  clipboard: "M10 8h28v36H10zM18 4h12v8H18zM15 20l2 2 4-4M24 20h10M15 30l2 2 4-4M24 30h10M15 38h4M24 38h8",
  openbook: "M4 10q10-4 20 2 10-6 20-2v28q-10-4-20 2-10-6-20-2zM24 12v28M34 6v12l3-2 3 2V7M8 18q7-2 12 1M8 24q7-2 12 1M28 24q7-3 12-1",
  envelope: "M4 10h40v28H4zM4 10l20 16 20-16M4 38l14-14M44 38L30 24",
  // campus life
  gradcap: "M2 18l22-10 22 10-22 10zM12 23v10c6 6 18 6 24 0V23M42 20v14l-2 4h4z",
  backpack: "M14 12a10 10 0 0 1 20 0v30H14zM18 12a6 6 0 0 1 12 0M14 26h20M20 26v6h8v-6M10 20v18h4M38 20v18h-4",
  bell: "M24 4v4M12 32V22a12 12 0 0 1 24 0v10l4 4H8zM20 40a4 4 0 0 0 8 0M4 18q-2-6 2-10M44 18q2-6-2-10",
  alarm: "M8 26a16 16 0 1 0 32 0a16 16 0 1 0-32 0M24 16v10l7 5M6 10l6-5M42 10l-6-5M12 42l-3 4M36 42l3 4",
  calendar: "M6 10h36v32H6zM6 18h36M14 4v10M34 4v10M12 24h4M22 24h4M32 24h4M12 32h4M22 32h4M31 31l5 5m0-5l-5 5",
  hourglass: "M10 4h28M10 44h28M14 4c0 14 20 14 20 20S14 30 14 44M34 4c0 14-20 14-20 20s20 6 20 20M20 38h8",
  trophy: "M14 4h20v12a10 10 0 0 1-20 0zM14 8H6a8 8 0 0 0 8 10M34 8h8a8 8 0 0 1-8 10M24 26v8M16 42h16v-8H16z",
  cup: "M8 18h26v12a10 10 0 0 1-10 10h-6A10 10 0 0 1 8 30zM34 22h4a5 5 0 0 1 0 10h-4M15 6c-2 3 2 5 0 8M22 4c-2 3 2 5 0 8M29 6c-2 3 2 5 0 8M4 44h34",
  glasses: "M4 24a7 7 0 1 0 14 0a7 7 0 1 0-14 0M30 24a7 7 0 1 0 14 0a7 7 0 1 0-14 0M18 24q6-4 12 0M4 22L1 17M44 22l3-5",
  headphones: "M8 30v-6a16 16 0 0 1 32 0v6M6 28h6v12H6zM36 28h6v12h-6z",
  music: "M10 36a5 4 0 1 0 10 0a5 4 0 1 0-10 0M20 36V8l18-4v26M28 30a5 4 0 1 0 10 0a5 4 0 1 0-10 0M20 14l18-4",
  key: "M6 20a8 8 0 1 0 16 0a8 8 0 1 0-16 0M22 20h22M36 20v6M42 20v8",
  lock: "M10 22h28v22H10zM16 22v-6a8 8 0 0 1 16 0v6M24 30v6",
  smile: "M6 24a18 18 0 1 0 36 0a18 18 0 1 0-36 0M17 19v3M31 19v3M16 30q8 7 16 0",
  cactus: "M20 44V10a4 4 0 0 1 8 0v34M20 26h-6a4 4 0 0 1-4-4v-6M28 22h6a4 4 0 0 0 4-4v-4M14 44h20",
  sprout: "M24 44V24M24 26C12 26 8 16 10 8c10 0 16 6 14 18M24 30c8 0 14-6 14-14-8 0-14 4-14 14",
  // sky & energy
  rocket: "M24 2c8 6 10 18 6 30H18C14 20 16 8 24 2zM18 32l-6 8 8-2M30 32l6 8-8-2M22 36l2 8 2-8M21 14a3 3 0 1 0 6 0a3 3 0 1 0-6 0",
  planet: "M14 24a10 10 0 1 0 20 0a10 10 0 1 0-20 0M8 31c-6 5 4 7 18 1s21-14 15-17",
  moon: "M30 6a18 18 0 1 0 12 30A14 14 0 0 1 30 6zM8 8h.1M14 4h.1",
  sun: "M16 24a8 8 0 1 0 16 0a8 8 0 1 0-16 0M24 4v6M24 38v6M4 24h6M38 24h6M10 10l4 4M34 34l4 4M38 10l-4 4M10 38l4-4",
  raincloud: "M10 26h26a7 7 0 0 0-2-14 10 10 0 0 0-19 2 6 6 0 0 0-5 12zM16 32l-2 6M24 32l-2 6M32 32l-2 6",
  bolt: "M28 2L10 26h12l-4 20 20-26H26z",
  plane: "M44 4L4 18l14 6 4 14 6-10zM18 24L44 4M2 44q6-2 9-8M8 46q3-1 4-3",
  star: "M24 6l5 11 12 1-9 8 3 12-11-7-11 7 3-12-9-8 12-1zM2 10h6M4 16h4",
  sparkle: "M24 4q2 18 20 20-18 2-20 20-2-18-20-20 18-2 20-20z",
  curlyarrow: "M4 38c10 0 8-24 20-24s10 18 0 18-6-22 18-22M36 4l6 6-8 3",
};

/** Tiny marks that fill the gaps between doodles. */
const FILLERS = [
  "M0 0h.1",
  "M-4 0h8M0-4v8",
  "M0-5q.6 4.4 5 5-4.4.6-5 5-.6-4.4-5-5 4.4-.6 5-5z",
  "M-3 0a3 3 0 1 0 6 0a3 3 0 1 0-6 0",
  "M-6 0q3-4 6 0t6 0",
  "M-3-3l6 6M3-3l-6 6",
  "M-5 2q2-6 5-2t5-2",
];

/* ---------------------------------------------------------------- seeded RNG */
export function mulberry32(seed: number) {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

function shuffle<T>(arr: T[], rnd: () => number) {
  const a = [...arr];
  for (let i = a.length - 1; i > 0; i--) {
    const j = Math.floor(rnd() * (i + 1));
    [a[i], a[j]] = [a[j] as T, a[i] as T];
  }
  return a;
}

/* ---------------------------------------------------------------- planes */
export type Plane = {
  name: "near" | "mid" | "far";
  seed: number;
  tile: number; // px, square
  grid: number; // cells per side
  scale: [number, number];
  stroke: number;
  wobble: number; // displacement for hand-drawn jitter
};

export const PLANES: Plane[] = [
  { name: "far", seed: 1913, tile: 600, grid: 10, scale: [0.4, 0.55], stroke: 2.6, wobble: 1.4 },
  { name: "mid", seed: 2718, tile: 720, grid: 9, scale: [0.6, 0.82], stroke: 2.2, wobble: 1.8 },
  { name: "near", seed: 3141, tile: 840, grid: 7, scale: [0.95, 1.25], stroke: 1.7, wobble: 2.2 },
];

/** Builds one seamless SVG tile for a plane. Deterministic for a given seed. */
export function planeSvg(p: Plane) {
  const rnd = mulberry32(p.seed);
  const names = Object.keys(DOODLES);
  let deck = shuffle(names, rnd);
  const cell = p.tile / p.grid;
  const out: string[] = [];

  const place = (d: string, x: number, y: number, r: number, s: number, centre: number) => {
    // Draw wrapped copies near edges so the tile repeats without seams.
    const reach = 40 * s;
    const xs = [x, ...(x < reach ? [x + p.tile] : []), ...(x > p.tile - reach ? [x - p.tile] : [])];
    const ys = [y, ...(y < reach ? [y + p.tile] : []), ...(y > p.tile - reach ? [y - p.tile] : [])];
    for (const cx of xs)
      for (const cy of ys)
        out.push(
          `<path transform="translate(${cx.toFixed(1)} ${cy.toFixed(1)}) rotate(${r.toFixed(1)}) scale(${s.toFixed(3)}) translate(${-centre} ${-centre})" d="${d}"/>`,
        );
  };

  for (let gy = 0; gy < p.grid; gy++) {
    for (let gx = 0; gx < p.grid; gx++) {
      // Offset every other row (brick layout) and jitter inside the cell.
      const ox = (gy % 2 ? cell / 2 : 0) + (rnd() - 0.5) * cell * 0.45;
      const oy = (rnd() - 0.5) * cell * 0.45;
      const x = ((((gx + 0.5) * cell + ox) % p.tile) + p.tile) % p.tile;
      const y = (gy + 0.5) * cell + oy;
      if (!deck.length) deck = shuffle(names, rnd);
      const name = deck.pop() as string;
      const s = p.scale[0] + rnd() * (p.scale[1] - p.scale[0]);
      place(DOODLES[name] as string, x, y, (rnd() - 0.5) * 50, s, 24);

      // 1–2 filler marks in the leftover space of the cell.
      const fillers = rnd() < 0.6 ? 1 : 2;
      for (let f = 0; f < fillers; f++) {
        const fx = (((x + (rnd() < 0.5 ? -1 : 1) * cell * (0.38 + rnd() * 0.12)) % p.tile) + p.tile) % p.tile;
        const fy = (((y + (rnd() - 0.5) * cell * 0.7) % p.tile) + p.tile) % p.tile;
        place(FILLERS[Math.floor(rnd() * FILLERS.length)] as string, fx, fy, rnd() * 90, 0.8 + rnd() * 0.5, 0);
      }
    }
  }

  return `<svg xmlns="http://www.w3.org/2000/svg" width="${p.tile}" height="${p.tile}" viewBox="0 0 ${p.tile} ${p.tile}">
<defs><filter id="w" x="-5%" y="-5%" width="110%" height="110%"><feTurbulence type="fractalNoise" baseFrequency="0.04" numOctaves="2" seed="${p.seed % 97}"/><feDisplacementMap in="SourceGraphic" scale="${p.wobble}"/></filter></defs>
<g filter="url(#w)" fill="none" stroke="#1f1a14" stroke-width="${p.stroke}" stroke-linecap="round" stroke-linejoin="round">${out.join("")}</g></svg>`;
}

/* ---------------------------------------------------------------- motion path */
/**
 * A closed, irregular loop: a sum of 3 harmonics with seeded amplitudes and
 * phases. As t goes 0→1 the point travels once around a lumpy, never-circular
 * path and returns exactly to its start, so the drift loops forever.
 */
export function loopPath(seed: number, radius: number) {
  const rnd = mulberry32(seed * 7919);
  const harmonics = [1, 2, 3].map((k) => ({
    k,
    ax: (radius / k) * (0.55 + rnd() * 0.6),
    ay: (radius / k) * (0.55 + rnd() * 0.6),
    px: rnd() * Math.PI * 2,
    py: rnd() * Math.PI * 2,
  }));
  const dir = rnd() < 0.5 ? -1 : 1;
  return (t: number) => {
    const th = dir * t * Math.PI * 2;
    let x = 0;
    let y = 0;
    for (const h of harmonics) {
      x += h.ax * Math.cos(h.k * th + h.px);
      y += h.ay * Math.sin(h.k * th + h.py);
    }
    return [x, y] as const;
  };
}

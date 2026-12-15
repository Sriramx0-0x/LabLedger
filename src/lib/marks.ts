/**
 * Mark analytics shared by teacher and student views.
 * A lab score = mean of the components it has, each out of maxMark.
 * codeMark only exists for labs with a C problem; a lab without one isn't marked down.
 */
export const MARK_FIELDS = ["recordMark", "testMark", "portalMark1", "portalMark2", "codeMark"] as const;
export type MarkField = (typeof MARK_FIELDS)[number];

export const MARK_LABELS: Record<MarkField, { short: string; long: string; source: "photo" | "portal" | "code" }> = {
  recordMark: { short: "Rec", long: "Record", source: "photo" },
  testMark: { short: "Test", long: "Test paper", source: "photo" },
  portalMark1: { short: "Obs", long: "Observation (portal)", source: "portal" },
  portalMark2: { short: "Viva", long: "Viva (portal)", source: "portal" },
  codeMark: { short: "Code", long: "C program", source: "code" },
};

/** Fields every attended lab is expected to have (codeMark is optional: not every lab has a C problem). */
const OPTIONAL_FIELDS: readonly MarkField[] = ["codeMark"];

export type EntryLike = {
  labNumber: number;
  present: boolean;
} & Record<MarkField, number | null>;

export type Tier = "poor" | "low" | "avg" | "good" | "great" | "none";

export function labScore(e: EntryLike): number | null {
  const vals = MARK_FIELDS.map((f) => e[f]).filter((v): v is number => v != null);
  if (!vals.length) return null;
  return vals.reduce((a, b) => a + b, 0) / vals.length;
}

export function tierFor(score: number | null, max = 5): Tier {
  if (score == null) return "none";
  const r = score / max;
  if (r <= 0.4) return "poor";
  if (r <= 0.55) return "low";
  if (r <= 0.72) return "avg";
  if (r < 0.9) return "good";
  return "great";
}

export const TIER_COLOR: Record<Tier, string> = {
  poor: "var(--tier-poor)",
  low: "var(--tier-low)",
  avg: "var(--tier-avg)",
  good: "var(--tier-good)",
  great: "var(--tier-great)",
  none: "var(--rule)",
};

export type StudentSummary = {
  average: number | null;
  attendance: { attended: number; held: number; pct: number };
  trend: number | null; // last 3 labs avg minus earlier avg
  hazard: boolean; // consistently ≤ 2/5
  star: boolean; // only perfect marks
  scores: { labNumber: number; score: number | null; present: boolean }[];
};

/**
 * Hazard: at least 3 scored labs and ≥ 2 of the last 3 at or below 2/5
 * (or the overall average itself is ≤ 2/5).
 * Star: every component of every attended lab is full marks (min 2 labs); a lab
 * without a C problem simply has no code mark to check.
 */
export function summarise(entries: EntryLike[], max = 5): StudentSummary {
  const sorted = [...entries].sort((a, b) => a.labNumber - b.labNumber);
  const scores = sorted.map((e) => ({ labNumber: e.labNumber, score: e.present ? labScore(e) : null, present: e.present }));
  const scored = scores.filter((s): s is typeof s & { score: number } => s.score != null);
  const average = scored.length ? scored.reduce((a, s) => a + s.score, 0) / scored.length : null;
  const held = sorted.length;
  const attended = sorted.filter((e) => e.present).length;

  const threshold = (2 / 5) * max;
  const last3 = scored.slice(-3);
  const hazard = scored.length >= 3 && (last3.filter((s) => s.score <= threshold).length >= 2 || (average != null && average <= threshold));

  const attendedEntries = sorted.filter((e) => e.present);
  const star =
    attendedEntries.length >= 2 &&
    attendedEntries.every((e) => MARK_FIELDS.every((f) => e[f] === max || (e[f] == null && OPTIONAL_FIELDS.includes(f)))) &&
    attended === held;

  let trend: number | null = null;
  if (scored.length >= 4) {
    const recent = scored.slice(-3);
    const earlier = scored.slice(0, -3);
    const avg = (xs: { score: number }[]) => xs.reduce((a, s) => a + s.score, 0) / xs.length;
    trend = avg(recent) - avg(earlier);
  }

  return {
    average,
    attendance: { attended, held, pct: held ? Math.round((attended / held) * 100) : 0 },
    trend,
    hazard,
    star,
    scores,
  };
}

export const fmt = (n: number | null | undefined, d = 1) => (n == null ? "—" : n.toFixed(d).replace(/\.0$/, ""));

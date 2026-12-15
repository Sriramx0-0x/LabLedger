import "server-only";
/**
 * Rate limiting: "at most N tries per key per time window".
 *
 * Fixed-window counters kept in this server's memory. Good for one server
 * (how LabLedger runs today). If it ever runs as several servers, each would
 * count separately: swap the Map for Redis/Upstash then; the callers don't change.
 *
 * Keys are things like "login-ip:10.0.0.5" or "login-account:teacher@x". Limit
 * per IP AND per account: per-IP stops one machine hammering; per-account stops
 * many machines guessing one person's password.
 */

export type Rule = { limit: number; windowMs: number };

export const RULES = {
  /** every login attempt from one IP. Generous on purpose: a whole class on college Wi-Fi can
   *  share ONE public IP (NAT), so 60 students signing in at lab start must fit. The
   *  per-account limit below is the real brute-force defence. */
  loginIp: { limit: 200, windowMs: 15 * 60_000 },
  /** FAILED logins for one account (from anywhere); a success clears it */
  loginAccount: { limit: 5, windowMs: 15 * 60_000 },
  /** wrong QR codes from one student */
  qrBadToken: { limit: 10, windowMs: 10 * 60_000 },
  /** sheet photos from one student (each one costs a paid OCR call) */
  sheetUpload: { limit: 12, windowMs: 10 * 60_000 },
  /** CSV imports by one teacher */
  csvImport: { limit: 10, windowMs: 10 * 60_000 },
  /** calendar notes by one student */
  notes: { limit: 30, windowMs: 60_000 },
  /** appearance saves by one student (clicking through palettes is quick; a script isn't) */
  appearance: { limit: 40, windowMs: 60_000 },
  /** "Run" presses by one student: each starts a sandbox container, so a script can't hog the runner */
  codeRun: { limit: 40, windowMs: 10 * 60_000 },
  /** "Submit" presses by one student (attempts are capped at 3 anyway; this stops hammering) */
  codeSubmit: { limit: 10, windowMs: 10 * 60_000 },
  /** problem saves and imports by one teacher */
  problemWrite: { limit: 60, windowMs: 10 * 60_000 },
} satisfies Record<string, Rule>;

type Bucket = { count: number; resetAt: number };

// On globalThis so Next's dev hot-reload doesn't wipe the counters.
const g = globalThis as unknown as { __rateLimit?: Map<string, Bucket> };
g.__rateLimit ??= new Map();
const buckets = g.__rateLimit;
const MAX_KEYS = 50_000; // memory bound: a flood of random keys can't grow this forever

function prune(now: number) {
  for (const [k, b] of buckets) if (b.resetAt <= now) buckets.delete(k);
}

export type Verdict = { ok: true; remaining: number } | { ok: false; retryAfterSec: number };

/** Look without counting: is this key already over its limit? */
export function check(key: string, rule: Rule, now = Date.now()): Verdict {
  const b = buckets.get(key);
  if (!b || b.resetAt <= now) return { ok: true, remaining: rule.limit };
  if (b.count >= rule.limit) return { ok: false, retryAfterSec: Math.ceil((b.resetAt - now) / 1000) };
  return { ok: true, remaining: rule.limit - b.count };
}

/** Count one attempt, then say whether it's allowed. */
export function hit(key: string, rule: Rule, now = Date.now()): Verdict {
  let b = buckets.get(key);
  if (!b || b.resetAt <= now) {
    if (buckets.size >= MAX_KEYS) prune(now);
    b = { count: 0, resetAt: now + rule.windowMs };
    buckets.set(key, b);
  }
  b.count++;
  if (b.count > rule.limit) return { ok: false, retryAfterSec: Math.ceil((b.resetAt - now) / 1000) };
  return { ok: true, remaining: rule.limit - b.count };
}

/** Forget a key (e.g. after a successful login). */
export function clear(key: string) {
  buckets.delete(key);
}

/** For tests. */
export function resetAll() {
  buckets.clear();
}

/** "3 minutes" / "40 seconds" for messages. */
export function waitText(sec: number) {
  return sec >= 90 ? `${Math.ceil(sec / 60)} minutes` : `${sec} seconds`;
}

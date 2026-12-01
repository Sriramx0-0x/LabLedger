import "server-only";
/**
 * The lab QR: a code that changes every 60 seconds (like an authenticator app).
 *
 * Pressing Start lab gives the session a fresh random secret. The code shown at
 * any moment is HMAC(secret, current minute): only the server can make it, and
 * a code from one minute is useless a little later.
 *
 * Why rotate: a FIXED code could be photographed once and sent to a friend at
 * home, and it would work for the whole lab. A rotating code makes a forwarded
 * photo go stale within a minute or two, so a student has to be looking at the
 * projector (or be fed codes live, which is far more effort and easy to spot).
 *
 * Why 60 s and not 20 s: the first version rotated every 20 s and expired on slow
 * phone connections. So each code is accepted during its own minute AND the
 * next one (60 to 120 s of life): enough for a slow scan, a code that flips
 * mid-scan, or a quick sign-in.
 *
 * Pressing End lab still closes the session: from then on every code is refused.
 */
import { createHmac, timingSafeEqual } from "node:crypto";

export const QR_WINDOW_MS = 60_000;
/** How many windows a code stays valid: its own + 1 more (60–120 s). */
const ACCEPT_WINDOWS = 2;
/** Codes up to 30 min old are recognised as "expired" (a helpful message) rather than "wrong". */
const RECOGNISE_WINDOWS = 30;

const windowAt = (now: number) => Math.floor(now / QR_WINDOW_MS);

function codeFor(secret: string, window: number) {
  return createHmac("sha256", secret).update(`lab-qr:${window}`).digest("base64url").slice(0, 16);
}

function same(a: string, b: string) {
  const x = Buffer.from(a);
  const y = Buffer.from(b);
  // constant-time compare: how long the check takes reveals nothing about how close a guess was
  return x.length === y.length && timingSafeEqual(x, y);
}

/** The code to show right now, and when it will change (epoch ms). */
export function tokenFor(secret: string, now = Date.now()) {
  const w = windowAt(now);
  return { token: codeFor(secret, w), changesAt: (w + 1) * QR_WINDOW_MS };
}

export type TokenCheck = "ok" | "expired" | "invalid";

/** ok: current or previous minute · expired: a real code of this lab, but too old · invalid: not this lab's code */
export function verifyToken(secret: string, token: string, now = Date.now()): TokenCheck {
  const w = windowAt(now);
  for (let i = 0; i < RECOGNISE_WINDOWS; i++) {
    if (same(codeFor(secret, w - i), token)) return i < ACCEPT_WINDOWS ? "ok" : "expired";
  }
  return "invalid";
}

/** A lab is live from Start lab until End lab, nothing else closes it. */
export function isLive(s: { status: string }) {
  return s.status === "OPEN";
}

import "server-only";
/**
 * Rotating QR tokens.
 * The teacher's screen shows a QR that changes every WINDOW seconds. A token is
 * HMAC(sessionSecret, window). A photo of the QR forwarded to an absent friend
 * stops working within ~2 windows, and the session itself stays open only while
 * the teacher's QR screen keeps sending heartbeats.
 */
import { createHmac, timingSafeEqual } from "node:crypto";

export const WINDOW_SECONDS = 20;
export const HEARTBEAT_TIMEOUT_MS = 15_000;

const windowAt = (t = Date.now()) => Math.floor(t / 1000 / WINDOW_SECONDS);

export function tokenFor(secret: string, w = windowAt()) {
  return createHmac("sha256", secret).update(String(w)).digest("base64url").slice(0, 16);
}

/** Accepts the current and the previous window (scan latency grace). */
export function verifyToken(secret: string, token: string) {
  const w = windowAt();
  return [w, w - 1].some((win) => {
    const expected = Buffer.from(tokenFor(secret, win));
    const got = Buffer.from(token);
    return expected.length === got.length && timingSafeEqual(expected, got);
  });
}

export function msUntilNextWindow() {
  return WINDOW_SECONDS * 1000 - (Date.now() % (WINDOW_SECONDS * 1000));
}

export function isLive(s: { status: string; lastHeartbeat: Date }) {
  return s.status === "OPEN" && Date.now() - s.lastHeartbeat.getTime() < HEARTBEAT_TIMEOUT_MS;
}

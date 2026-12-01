import "server-only";
/**
 * One QR per lab session.
 * Pressing Start lab gives the session a fresh random secret, and the QR token
 * is HMAC(secret). The same code stays valid for the whole lab, so a slow
 * phone connection can't make it expire mid-scan. Pressing End lab closes the
 * session: from then on the code is refused, and so are sheet uploads.
 */
import { createHmac, timingSafeEqual } from "node:crypto";

export function tokenFor(secret: string) {
  return createHmac("sha256", secret).update("lab-qr").digest("base64url").slice(0, 16);
}

export function verifyToken(secret: string, token: string) {
  const expected = Buffer.from(tokenFor(secret));
  const got = Buffer.from(token);
  return expected.length === got.length && timingSafeEqual(expected, got);
}

/** A lab is live from Start lab until End lab, nothing else closes it. */
export function isLive(s: { status: string }) {
  return s.status === "OPEN";
}

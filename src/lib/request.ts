import "server-only";
import { isIP } from "node:net";
import { headers } from "next/headers";

/**
 * The caller's IP address, for the audit log and rate limits.
 *
 * Trust model: X-Forwarded-For is just a header, and a client can send any
 * value. It is only trustworthy when OUR reverse proxy (nginx, Vercel, ...)
 * overwrites it. So:
 *   - TRUST_PROXY=1 (set this in production behind a proxy): use the first
 *     X-Forwarded-For entry, which our proxy set.
 *   - otherwise (dev, LAN): use X-Real-IP / the last X-Forwarded-For entry,
 *     which Next's own server adds from the real socket, so a client can't
 *     pick it.
 * Anything that isn't a valid IP becomes null rather than being stored.
 */
export async function clientIp(h?: Headers): Promise<string | null> {
  const hs = h ?? (await headers());
  const xff = (hs.get("x-forwarded-for") ?? "")
    .split(",")
    .map((s) => s.trim())
    .filter(Boolean);
  const candidate = process.env.TRUST_PROXY === "1" ? xff[0] : (hs.get("x-real-ip") ?? xff.at(-1));
  const ip = candidate?.replace(/^::ffff:/, "");
  return ip && isIP(ip) ? ip : null;
}

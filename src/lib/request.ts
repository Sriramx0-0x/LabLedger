import "server-only";
import { isIP } from "node:net";
import { headers } from "next/headers";

/**
 * The caller's IP address, for the audit log and the per-IP login limit.
 *
 * Trust model (important): X-Forwarded-For / X-Real-IP are just headers, and a
 * client can send any value. Next only fills X-Forwarded-For from the real
 * socket when the request didn't bring one (`??=` in next/dist/server/base-server.js),
 * so WITHOUT a reverse proxy in front, this value is best-effort: a client can fake it.
 *
 *   - Production: put nginx/Caddy in front and make it OVERWRITE the header
 *     (nginx: `proxy_set_header X-Real-IP $remote_addr;`), then set TRUST_PROXY=1.
 *     The value is then trustworthy.
 *   - Until then (dev/LAN): treat it as a hint. That's why every rate limit that
 *     matters is keyed by ACCOUNT or STUDENT, not by IP (see rate-limit.ts).
 *
 * Anything that isn't a valid IP becomes null rather than being stored.
 */
export async function clientIp(h?: Headers): Promise<string | null> {
  const hs = h ?? (await headers());
  const xff = (hs.get("x-forwarded-for") ?? "")
    .split(",")
    .map((s) => s.trim())
    .filter(Boolean);
  // Behind our proxy, X-Real-IP is what the proxy saw. Otherwise take the first hop we were told.
  const candidate = process.env.TRUST_PROXY === "1" ? (hs.get("x-real-ip") ?? xff[0]) : (xff[0] ?? hs.get("x-real-ip"));
  const ip = candidate?.replace(/^::ffff:/, "");
  return ip && isIP(ip) ? ip : null;
}

import { networkInterfaces } from "node:os";
import type { NextConfig } from "next";

const prod = process.env.NODE_ENV === "production";

/**
 * Security headers on EVERY response (pages, API, static files).
 * The page CSP with its per-request nonce is set in src/middleware.ts.
 */
const securityHeaders = [
  // Don't guess file types: a "photo" can't be run as a script.
  { key: "X-Content-Type-Options", value: "nosniff" },
  // Never tell other sites which page linked to them (scan URLs once held the QR token).
  { key: "Referrer-Policy", value: "same-origin" },
  // Old-browser version of CSP frame-ancestors: no iframes of our pages.
  { key: "X-Frame-Options", value: "DENY" },
  // Powerful browser features: camera + wake lock for our own pages only, everything else off.
  {
    key: "Permissions-Policy",
    value: "camera=(self), screen-wake-lock=(self), microphone=(), geolocation=(), payment=(), usb=()",
  },
  // Pages we open in a new window can't reach back into ours (window.opener).
  { key: "Cross-Origin-Opener-Policy", value: "same-origin" },
  // Other sites can't load our photos, scripts or JSON into their pages.
  { key: "Cross-Origin-Resource-Policy", value: "same-origin" },
  // HTTPS only, for 2 years, once we serve real HTTPS (browsers ignore it on plain http / IPs).
  ...(prod ? [{ key: "Strict-Transport-Security", value: "max-age=63072000; includeSubDomains" }] : []),
];

const nextConfig: NextConfig = {
  devIndicators: false,
  poweredByHeader: false, // don't advertise "X-Powered-By: Next.js"
  // phones open the dev server by LAN address, which changes per network: allow whatever this machine has now
  allowedDevOrigins: [
    "localhost",
    ...Object.values(networkInterfaces())
      .flat()
      .flatMap((n) => (n && n.family === "IPv4" && !n.internal ? [n.address] : [])),
  ],
  experimental: {
    // No server action takes a file (photos and CSVs go to /api routes with their own limits).
    serverActions: { bodySizeLimit: "1mb" },
  },
  async headers() {
    return [
      { source: "/:path*", headers: securityHeaders },
      // JSON / CSV / photo responses never need to run or load anything.
      // No copy is kept either: lab PCs are shared, and the next person can open the browser cache.
      {
        source: "/api/:path*",
        headers: [
          { key: "Content-Security-Policy", value: "default-src 'none'; frame-ancestors 'none'" },
          { key: "Cache-Control", value: "private, no-store" },
        ],
      },
    ];
  },
};

export default nextConfig;

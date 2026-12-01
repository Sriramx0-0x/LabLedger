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
    value: "camera=(self), screen-wake-lock=(self), microphone=(), geolocation=(), payment=(), usb=(), browsing-topics=()",
  },
  // Pages we open in a new window can't reach back into ours (window.opener).
  { key: "Cross-Origin-Opener-Policy", value: "same-origin" },
  // HTTPS only, for 2 years, once we serve real HTTPS (browsers ignore it on plain http / IPs).
  ...(prod ? [{ key: "Strict-Transport-Security", value: "max-age=63072000; includeSubDomains" }] : []),
];

const nextConfig: NextConfig = {
  devIndicators: false,
  poweredByHeader: false, // don't advertise "X-Powered-By: Next.js"
  // the lab PC / phones open the dev server by LAN address
  allowedDevOrigins: ["10.20.190.163", "localhost"],
  experimental: {
    // No server action takes a file (photos and CSVs go to /api routes with their own limits).
    serverActions: { bodySizeLimit: "1mb" },
  },
  async headers() {
    return [
      { source: "/:path*", headers: securityHeaders },
      // JSON / CSV / photo responses never need to run or load anything.
      { source: "/api/:path*", headers: [{ key: "Content-Security-Policy", value: "default-src 'none'; frame-ancestors 'none'" }] },
    ];
  },
};

export default nextConfig;

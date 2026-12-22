/**
 * Content-Security-Policy with a fresh nonce on every page request.
 *
 * CSP tells the browser which scripts, styles, images and connections this page
 * may use. If an attacker ever gets HTML into a page (XSS), their <script> has
 * no nonce, so the browser refuses to run it.
 *
 *   nonce          a random value made per request; Next reads it from the CSP
 *                  header below and stamps it on its own <script> tags. Our one
 *                  inline script (layout.tsx) reads it from the x-nonce header.
 *   strict-dynamic scripts that a nonce'd script loads (Next's code-split chunks)
 *                  are trusted too, so we don't have to list every file.
 *
 * The fixed headers (HSTS, Permissions-Policy, ...) live in next.config.ts.
 *
 * Also: the CSRF Origin check for /api (see sameOrigin below).
 */
import { type NextRequest, NextResponse } from "next/server";

export function buildCsp(nonce: string, dev: boolean) {
  return [
    "default-src 'self'",
    // dev only: React's dev build uses eval for better error messages
    `script-src 'self' 'nonce-${nonce}' 'strict-dynamic'${dev ? " 'unsafe-eval'" : ""}`,
    // inline STYLES stay allowed: framer-motion and the 3D card set style="" attributes.
    // (Style injection can't run code; script injection is what CSP must stop.)
    "style-src 'self' 'unsafe-inline'",
    "img-src 'self' data: blob:", // blob: = camera preview, data: = canvas textures
    "font-src 'self' data:",
    `connect-src 'self'${dev ? " ws: wss:" : ""}`, // dev: hot reload websocket
    "worker-src 'self' blob:", // notification service worker
    "media-src 'self' blob:",
    "object-src 'none'", // no plugins / <embed>
    "base-uri 'self'", // stops <base href="evil"> re-pointing relative URLs
    "form-action 'self'", // forms can only post back to us
    "frame-ancestors 'none'", // nobody may put us in an iframe (clickjacking)
    ...(dev ? [] : ["upgrade-insecure-requests"]),
  ].join("; ");
}

/**
 * CSRF defence for API routes. A request that CHANGES something (POST, PUT,
 * PATCH, DELETE) must come from one of our own pages: the browser sets the
 * Origin header itself and page scripts can't forge it. Server actions get
 * the same check from Next automatically; plain /api routes don't, hence this.
 *
 * Why not rely on SameSite=Lax cookies alone: "same-site" ignores the port, so
 * another app on this machine (e.g. :8080) still gets our cookie sent along.
 * Origin compares scheme + host + port.
 */
const UNSAFE = new Set(["POST", "PUT", "PATCH", "DELETE"]);

export function sameOrigin(req: NextRequest) {
  if (!UNSAFE.has(req.method)) return true;
  const origin = req.headers.get("origin");
  if (!origin) return false; // every modern browser sends it on these methods; a missing one is suspicious
  const host = process.env.TRUST_PROXY === "1" ? (req.headers.get("x-forwarded-host") ?? req.headers.get("host")) : req.headers.get("host");
  try {
    return new URL(origin).host === host;
  } catch {
    return false; // "null" or garbage
  }
}

export function middleware(req: NextRequest) {
  if (req.nextUrl.pathname.startsWith("/api/")) {
    if (!sameOrigin(req)) return NextResponse.json({ error: "Cross-site request refused" }, { status: 403 });
    return NextResponse.next(); // API responses get their CSP from next.config.ts
  }

  const nonce = btoa(crypto.randomUUID());
  const csp = buildCsp(nonce, process.env.NODE_ENV !== "production");

  // Next looks for the CSP on the REQUEST to find the nonce for its own scripts.
  const requestHeaders = new Headers(req.headers);
  requestHeaders.set("x-nonce", nonce);
  requestHeaders.set("Content-Security-Policy", csp);

  const res = NextResponse.next({ request: { headers: requestHeaders } });
  res.headers.set("Content-Security-Policy", csp);
  return res;
}

export const config = {
  matcher: [
    "/api/:path*",
    {
      // pages only: not API routes, built assets, or the files in public/. Named exactly, so a page
      // address that happens to contain a dot still gets the policy.
      source: "/((?!api/|_next/static|_next/image|favicon.ico$|sw.js$|brand/).*)",
      // skip link prefetches (they don't render a document)
      missing: [
        { type: "header", key: "next-router-prefetch" },
        { type: "header", key: "purpose", value: "prefetch" },
      ],
    },
  ],
};

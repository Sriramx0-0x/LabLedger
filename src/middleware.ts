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
    "worker-src 'self' blob:", // page-curl worker + notification service worker
    "media-src 'self' blob:",
    "object-src 'none'", // no plugins / <embed>
    "base-uri 'self'", // stops <base href="evil"> re-pointing relative URLs
    "form-action 'self'", // forms can only post back to us
    "frame-ancestors 'none'", // nobody may put us in an iframe (clickjacking)
    ...(dev ? [] : ["upgrade-insecure-requests"]),
  ].join("; ");
}

export function middleware(req: NextRequest) {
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
    {
      // pages only: not API routes, built assets, or files like /sw.js and /brand/*.png
      source: "/((?!api|_next/static|_next/image|favicon.ico|.*\\.[a-z0-9]+$).*)",
      // skip link prefetches (they don't render a document)
      missing: [
        { type: "header", key: "next-router-prefetch" },
        { type: "header", key: "purpose", value: "prefetch" },
      ],
    },
  ],
};

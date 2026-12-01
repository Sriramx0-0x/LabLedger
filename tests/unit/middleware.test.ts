import { NextRequest } from "next/server";
import { describe, expect, it } from "vitest";
import { buildCsp, middleware, sameOrigin } from "@/middleware";

const req = (method: string, headers: Record<string, string>, path = "/api/import") =>
  new NextRequest(`https://labledger.test${path}`, { method, headers: { host: "labledger.test", ...headers } });

describe("CSRF: Origin check on /api", () => {
  it("allows our own pages", () => {
    expect(sameOrigin(req("POST", { origin: "https://labledger.test" }))).toBe(true);
  });
  it("allows reads (GET) without Origin", () => {
    expect(sameOrigin(req("GET", {}))).toBe(true);
  });
  it.each([
    ["another site", "https://evil.example"],
    ["same host, other port (same-SITE but not same-ORIGIN)", "https://labledger.test:8080"],
    ["a sandboxed iframe", "null"],
  ])("refuses %s", (_, origin) => {
    expect(sameOrigin(req("POST", { origin }))).toBe(false);
  });
  it("refuses a POST with no Origin at all", () => {
    expect(sameOrigin(req("POST", {}))).toBe(false);
  });
  it("the middleware answers 403 before the route runs", async () => {
    const res = middleware(req("POST", { origin: "https://evil.example" }));
    expect(res.status).toBe(403);
    expect(await res.json()).toEqual({ error: "Cross-site request refused" });
  });
});

describe("CSP", () => {
  it("pages get a nonce'd script policy and can't be framed", () => {
    const res = middleware(req("GET", {}, "/student"));
    const csp = res.headers.get("content-security-policy") ?? "";
    expect(csp).toMatch(/script-src 'self' 'nonce-[A-Za-z0-9+/=]+' 'strict-dynamic'/);
    expect(csp).toContain("frame-ancestors 'none'");
    expect(csp).toContain("object-src 'none'");
  });
  it("a fresh nonce every request", () => {
    const a = middleware(req("GET", {}, "/student")).headers.get("content-security-policy");
    const b = middleware(req("GET", {}, "/student")).headers.get("content-security-policy");
    expect(a).not.toBe(b);
  });
  it("production policy has no unsafe-eval", () => {
    expect(buildCsp("n", false)).not.toContain("unsafe-eval");
    expect(buildCsp("n", true)).toContain("unsafe-eval");
  });
});

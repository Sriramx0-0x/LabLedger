import { beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("server-only", () => ({}));
const { check, clear, hit, resetAll, waitText } = await import("@/lib/rate-limit");

const rule = { limit: 3, windowMs: 60_000 };
const T = 1_000_000; // a fixed "now" so the test doesn't depend on the real clock

describe("rate limiter", () => {
  beforeEach(() => resetAll());

  it("allows up to the limit, then refuses with how long to wait", () => {
    expect(hit("k", rule, T)).toEqual({ ok: true, remaining: 2 });
    hit("k", rule, T);
    expect(hit("k", rule, T)).toEqual({ ok: true, remaining: 0 });
    expect(hit("k", rule, T + 15_000)).toEqual({ ok: false, retryAfterSec: 45 });
  });

  it("opens again once the window has passed", () => {
    for (let i = 0; i < 4; i++) hit("k", rule, T);
    expect(hit("k", rule, T + 60_000).ok).toBe(true);
  });

  it("keys are separate (one student can't use up another's limit)", () => {
    for (let i = 0; i < 4; i++) hit("a", rule, T);
    expect(hit("b", rule, T).ok).toBe(true);
  });

  it("check() looks without counting; clear() forgets", () => {
    for (let i = 0; i < 3; i++) hit("k", rule, T);
    expect(check("k", rule, T).ok).toBe(false);
    expect(check("k", rule, T).ok).toBe(false); // still not counted further
    clear("k");
    expect(check("k", rule, T).ok).toBe(true);
  });

  it("waitText", () => {
    expect(waitText(40)).toBe("40 seconds");
    expect(waitText(600)).toBe("10 minutes");
  });
});

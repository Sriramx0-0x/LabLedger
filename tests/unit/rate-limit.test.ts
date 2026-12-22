import { beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("server-only", () => ({}));
const { clear, hit, resetAll, waitText } = await import("@/lib/rate-limit");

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

  it("clear() forgets", () => {
    for (let i = 0; i < 4; i++) hit("k", rule, T);
    clear("k");
    expect(hit("k", rule, T)).toEqual({ ok: true, remaining: 2 });
  });

  it("a flood of made-up keys can't fill the memory: the oldest is dropped", () => {
    for (let i = 0; i < 50_001; i++) hit(`k${i}`, rule, T);
    expect(hit("k50000", rule, T)).toEqual({ ok: true, remaining: 1 }); // the newest is still counted
    expect(hit("k0", rule, T)).toEqual({ ok: true, remaining: 2 }); // the oldest was forgotten
  });

  it("waitText", () => {
    expect(waitText(40)).toBe("40 seconds");
    expect(waitText(600)).toBe("10 minutes");
  });
});

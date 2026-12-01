import { describe, expect, it, vi } from "vitest";

vi.mock("server-only", () => ({}));
const { QR_WINDOW_MS, tokenFor, verifyToken } = await import("@/lib/qr-token");

const secret = "a".repeat(64);
const T = 1_800_000_000_000; // a fixed moment, exactly on a minute boundary
const min = QR_WINDOW_MS;

describe("rotating lab QR (60 s)", () => {
  it("the code changes every minute", () => {
    expect(tokenFor(secret, T).token).not.toBe(tokenFor(secret, T + min).token);
    expect(tokenFor(secret, T).token).toBe(tokenFor(secret, T + 59_999).token); // same minute, same code
    expect(tokenFor(secret, T + 20_000).changesAt).toBe(T + min);
  });

  it("a code works during its own minute and the next (slow phones, flips mid-scan)", () => {
    const { token } = tokenFor(secret, T + 55_000); // shown 5 s before it changes
    expect(verifyToken(secret, token, T + 55_000)).toBe("ok");
    expect(verifyToken(secret, token, T + min + 50_000)).toBe("ok"); // ~55 s later, next minute
  });

  it("a forwarded photo goes stale: two minutes later it's refused as expired", () => {
    const { token } = tokenFor(secret, T);
    expect(verifyToken(secret, token, T + 2 * min)).toBe("expired");
    expect(verifyToken(secret, token, T + 20 * min)).toBe("expired");
  });

  it("a code from another lab (different secret) or a guess is invalid, not 'expired'", () => {
    const other = tokenFor("b".repeat(64), T).token;
    expect(verifyToken(secret, other, T)).toBe("invalid");
    expect(verifyToken(secret, "AAAAAAAAAAAAAAAA", T)).toBe("invalid");
    expect(verifyToken(secret, "", T)).toBe("invalid");
  });

  it("End lab → Start lab gives a new secret, so every old code dies", () => {
    const old = tokenFor(secret, T).token;
    expect(verifyToken("c".repeat(64), old, T)).toBe("invalid");
  });
});

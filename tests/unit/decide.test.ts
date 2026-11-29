/**
 * The safety rules. The single most important property:
 *   a mark is only auto-accepted when there is no doubt at all.
 */
import { describe, expect, it } from "vitest";
import { decide, normalizeUsn, parseMark } from "@/lib/reader/decide";
import { expRecord, expTest, f, fu, recordReading, testReading } from "./helpers";

const both = <T>(fn: (r: "documentai" | "claude") => T) => [fn("documentai"), fn("claude")];

describe("parseMark: only a single whole number 0..5 is a valid mark", () => {
  it.each([
    ["4", 4],
    [" 5 ", 5],
    ["0", 0],
    ["(3)", 3],
  ])("%s → %s", (raw, v) => expect(parseMark(raw, 5)).toBe(v));
  it.each(["6", "4.5", "4/5", "45", "", "four", "4 5", "-1", "½"])("rejects %s", (raw) => expect(parseMark(raw, 5)).toBeNull());
});

describe("normalizeUsn", () => {
  it("ignores case and spacing", () => expect(normalizeUsn(" 1ll26 cs001 ")).toBe("1LL26CS001"));
});

describe("TEST sheet", () => {
  it("auto-accepts only when both readers agree and every check passes", () => {
    const d = decide(
      both((r) => testReading(r)),
      [],
      expTest(),
    );
    expect(d.outcome).toBe("ACCEPT");
    expect(d.mark).toBe(4);
    expect(d.reasons).toEqual([]);
  });

  it("never auto-accepts with a single reader (policy needs two)", () => {
    const d = decide([testReading("documentai")], [], expTest());
    expect(d.outcome).toBe("REVIEW");
    expect(d.reasons.join()).toMatch(/Pilot mode/);
  });

  it("reviews when a reader failed, even if the other is confident", () => {
    const d = decide([testReading("documentai")], [{ reader: "claude", error: "timeout" }], expTest());
    expect(d.outcome).toBe("REVIEW");
  });

  it("reviews when the readers disagree on the mark", () => {
    const d = decide([testReading("documentai", { mark: f(4, "4") }), testReading("claude", { mark: f(1, "1") })], [], expTest());
    expect(d.outcome).toBe("REVIEW");
    expect(d.reasons.join()).toMatch(/disagree/);
  });

  it("reviews a low-confidence mark", () => {
    const d = decide(
      both((r) => testReading(r, { mark: f(4, "4", 0.6) })),
      [],
      expTest(),
    );
    expect(d.outcome).toBe("REVIEW");
    expect(d.reasons.join()).toMatch(/hard to read/);
  });

  it("reviews a suspected overwrite even when the digits agree", () => {
    const d = decide([testReading("documentai"), testReading("claude", { mark: f(4, "4", 0.95, true) })], [], expTest());
    expect(d.outcome).toBe("REVIEW");
    expect(d.reasons.join()).toMatch(/overwritten/);
  });

  it.each(["4.5", "4/5", "6", "45"])("reviews an invalid mark text %s", (raw) => {
    const d = decide(
      both((r) => testReading(r, { mark: f(null, raw) })),
      [],
      expTest(),
    );
    expect(d.outcome).toBe("REVIEW");
  });

  it("asks for a retake when there is no mark at all", () => {
    const d = decide(
      both((r) => testReading(r, { mark: f(null, "") })),
      [],
      expTest(),
    );
    expect(d.outcome).toBe("RETAKE");
    expect(d.message).toMatch(/grade/);
  });

  it("asks for a retake on an old sheet (another lab), confidently read by both", () => {
    const d = decide(
      both((r) => testReading(r, { lab: f(5, "5") })),
      [],
      expTest(),
    );
    expect(d.outcome).toBe("RETAKE");
    expect(d.message).toMatch(/Lab 5/);
  });

  it("reviews (not retake) when only one reader thinks it's another lab", () => {
    const d = decide([testReading("documentai", { lab: f(3, "3") }), testReading("claude")], [], expTest());
    expect(d.outcome).toBe("REVIEW");
  });

  it("reviews someone else's USN", () => {
    const d = decide(
      both((r) => testReading(r, { usn: fu("1LL26CS014", "1LL26CS014") })),
      [],
      expTest(),
    );
    expect(d.outcome).toBe("REVIEW");
    expect(d.reasons.join()).toMatch(/someone else/);
  });

  it("reviews a missing USN or lab number", () => {
    expect(
      decide(
        both((r) => testReading(r, { usn: fu(null, "") })),
        [],
        expTest(),
      ).outcome,
    ).toBe("REVIEW");
    expect(
      decide(
        both((r) => testReading(r, { lab: f(null, "") })),
        [],
        expTest(),
      ).outcome,
    ).toBe("REVIEW");
  });

  it("asks for a retake when no reader can read the photo", () => {
    const d = decide(
      [],
      [
        { reader: "documentai", error: "x" },
        { reader: "claude", error: "y" },
      ],
      expTest(),
    );
    expect(d.outcome).toBe("RETAKE");
  });
});

describe("RECORD index page", () => {
  it("auto-accepts when today's row is clear and every earlier row matches what we stored", () => {
    const d = decide(
      both((r) => recordReading(r)),
      [],
      expRecord(),
    );
    expect(d.outcome).toBe("ACCEPT");
    expect(d.mark).toBe(4);
  });

  it("flags someone else's record book (earlier marks don't match ours)", () => {
    const rows = [
      { lab: f(1, "1"), mark: f(2, "2") },
      { lab: f(2, "2"), mark: f(3, "3") },
      { lab: f(3, "3"), mark: f(3, "3") },
      { lab: f(8, "8"), mark: f(5, "5") },
    ];
    const d = decide(
      both((r) => recordReading(r, { rows })),
      [],
      expRecord(),
    );
    expect(d.outcome).toBe("REVIEW");
    expect(d.reasons.join()).toMatch(/someone else's record/);
  });

  it("flags a single changed old mark", () => {
    const rows = [
      { lab: f(5, "5"), mark: f(5, "5") },
      { lab: f(6, "6"), mark: f(5, "5") }, // we stored 4
      { lab: f(8, "8"), mark: f(4, "4") },
    ];
    const d = decide(
      both((r) => recordReading(r, { rows })),
      [],
      expRecord(),
    );
    expect(d.outcome).toBe("REVIEW");
    expect(d.reasons.join()).toMatch(/old mark may have been changed/);
  });

  it("asks for a retake when today's lab isn't in the index yet", () => {
    const rows = [{ lab: f(7, "7"), mark: f(3, "3") }];
    const d = decide(
      both((r) => recordReading(r, { rows })),
      [],
      expRecord(),
    );
    expect(d.outcome).toBe("RETAKE");
    expect(d.message).toMatch(/isn't in your index yet/);
  });

  it("asks for a retake when today's mark cell is blank (not graded yet)", () => {
    const d = decide(
      both((r) => recordReading(r, { today: f(null, "") })),
      [],
      expRecord(),
    );
    expect(d.outcome).toBe("RETAKE");
  });

  it("asks for a retake when there is no table on the photo", () => {
    const d = decide(
      both((r) => recordReading(r, { tableFound: false, rows: [] })),
      [],
      expRecord(),
    );
    expect(d.outcome).toBe("RETAKE");
  });

  it("reviews when today's lab appears twice", () => {
    const rows = [
      { lab: f(8, "8"), mark: f(4, "4") },
      { lab: f(8, "8"), mark: f(4, "4") },
    ];
    expect(
      decide(
        both((r) => recordReading(r, { rows })),
        [],
        expRecord(),
      ).outcome,
    ).toBe("REVIEW");
  });

  it("reviews when readers disagree on today's mark", () => {
    const d = decide([recordReading("documentai", { today: f(4, "4") }), recordReading("claude", { today: f(1, "1") })], [], expRecord());
    expect(d.outcome).toBe("REVIEW");
  });

  it("does not let an unreadable OLD row block a clean today's row", () => {
    const rows = [
      { lab: f(3, "3"), mark: f(null, "~", 0.3) },
      { lab: f(8, "8"), mark: f(4, "4") },
    ];
    expect(
      decide(
        both((r) => recordReading(r, { rows })),
        [],
        expRecord(),
      ).outcome,
    ).toBe("ACCEPT");
  });
});

describe("the invariant: nothing uncertain is ever auto-accepted", () => {
  // Brute-force a grid of messy situations; ACCEPT may only appear when everything is clean.
  const confs = [0.99, 0.84, 0.5];
  const marks: [number | null, string][] = [
    [4, "4"],
    [1, "1"],
    [null, "4.5"],
    [null, ""],
  ];
  for (const ca of confs)
    for (const cb of confs)
      for (const [va, ra] of marks)
        for (const [vb, rb] of marks)
          for (const ow of [false, true]) {
            const clean = ca >= 0.85 && cb >= 0.85 && va != null && va === vb && !ow;
            it(`conf ${ca}/${cb} marks ${ra || "∅"}/${rb || "∅"} overwrite ${ow} → ${clean ? "ACCEPT" : "not accept"}`, () => {
              const d = decide(
                [testReading("documentai", { mark: f(va, ra, ca) }), testReading("claude", { mark: f(vb, rb, cb, ow) })],
                [],
                expTest(),
              );
              if (clean) {
                expect(d.outcome).toBe("ACCEPT");
                expect(d.mark).toBe(va); // and it's exactly the mark both read
              } else expect(d.outcome).not.toBe("ACCEPT");
            });
          }
});

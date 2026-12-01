import { describe, expect, it } from "vitest";
import { Id, IsoDate, MarkText, OptionalMark } from "@/lib/validation";

describe("Id", () => {
  it("accepts database ids", () => {
    expect(Id.parse("cmibx3k2p0000abcd1234efgh")).toBe("cmibx3k2p0000abcd1234efgh");
  });
  it.each(["", "a b", "../etc/passwd", "x".repeat(65), "1; DROP TABLE", "<script>"])("refuses %j", (v) => {
    expect(Id.safeParse(v).success).toBe(false);
  });
  it("refuses non-strings (e.g. a File from a form)", () => {
    expect(Id.safeParse(null).success).toBe(false);
    expect(Id.safeParse(42).success).toBe(false);
  });
});

describe("MarkText (whole-number marks)", () => {
  it.each([
    ["0", 0],
    ["5", 5],
    [" 3 ", 3],
  ])("accepts %j", (v, n) => {
    expect(MarkText.parse(v)).toBe(n);
  });
  // Number() would happily turn all of these into numbers:
  it.each(["2.5", "1e0", "0x3", "-1", "Infinity", "", "five", "1000"])("refuses %j", (v) => {
    expect(MarkText.safeParse(v).success).toBe(false);
  });
  it("OptionalMark: empty means no mark", () => {
    expect(OptionalMark.parse("")).toBeNull();
    expect(OptionalMark.parse("4")).toBe(4);
  });
});

describe("IsoDate", () => {
  it("accepts real dates", () => {
    expect(IsoDate.parse("2026-12-01")).toBe("2026-12-01");
    expect(IsoDate.safeParse("2028-02-29").success).toBe(true); // leap year
  });
  it.each(["2026-02-31", "2026-13-01", "2027-02-29", "01-12-2026", "2026-12-1", "yesterday"])("refuses %j", (v) => {
    expect(IsoDate.safeParse(v).success).toBe(false);
  });
});

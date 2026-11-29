/** Pilot evidence: replaying teacher-checked sheets as if Google alone were trusted. */
import { describe, expect, it } from "vitest";
import { evaluatePilot } from "@/lib/reader/pilot";
import { expTest, f, testReading } from "./helpers";

const item = (mark: number | null, raw: string, final: number | null, conf = 0.97) => ({
  readings: [testReading("documentai", { mark: f(mark, raw, conf) })],
  failures: [],
  expected: expTest(),
  final,
});

describe("evaluatePilot", () => {
  it("counts confident matching reads as safe would-accepts", () => {
    const r = evaluatePilot([item(4, "4", 4), item(5, "5", 5)]);
    expect(r).toMatchObject({ decided: 2, wouldAccept: 2, wouldAcceptWrong: 0, readerMatchedTeacher: 2 });
  });

  it("flags a confident read the teacher corrected as a WRONG would-accept", () => {
    const r = evaluatePilot([item(4, "4", 3)]);
    expect(r.wouldAcceptWrong).toBe(1);
    expect(r.examples[0]).toMatchObject({ final: 3, would: 4 });
  });

  it("does not count low-confidence reads as would-accepts (they'd go to review anyway)", () => {
    const r = evaluatePilot([item(4, "4", 3, 0.5)]);
    expect(r.wouldAccept).toBe(0);
    expect(r.wouldAcceptWrong).toBe(0);
  });

  it("flags a would-accept where the teacher asked for a retake", () => {
    const r = evaluatePilot([item(4, "4", null)]);
    expect(r.wouldAcceptRejected).toBe(1);
  });
});

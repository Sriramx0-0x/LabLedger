/** Turning Document AI output into the two known sheet layouts. */
import { describe, expect, it } from "vitest";
import { parseRecordIndex, parseTestSheet } from "@/lib/reader/layout";
import { docWithTable, docWithTokens } from "./helpers";

const HEADER = ["Lab No", "Lab Name", "Start Date", "End Date", "Marks", "Signature"];
const row = (lab: string, mark: string) => [lab, "Program", "01/10", "01/10", mark, "sig"];

describe("record index page", () => {
  it("reads lab number + marks per row and ignores the other columns", () => {
    const r = parseRecordIndex(docWithTable(HEADER, [row("1", "4"), row("2", "5"), row("8", "3")]), 5);
    expect(r.tableFound).toBe(true);
    expect(r.rows.map((x) => [x.lab.value, x.mark.value])).toEqual([
      [1, 4],
      [2, 5],
      [8, 3],
    ]);
  });

  it("works when the header comes back as the first body row", () => {
    const r = parseRecordIndex(docWithTable(HEADER, [row("1", "4")], { headerAsBody: true }), 5);
    expect(r.rows).toHaveLength(1);
    expect(r.rows[0]?.mark.value).toBe(4);
  });

  it("finds the Marks column wherever it is", () => {
    const r = parseRecordIndex(docWithTable(["S.No", "Marks", "Name"], [["3", "2", "x"]]), 5);
    expect(r.rows[0]?.lab.value).toBe(3);
    expect(r.rows[0]?.mark.value).toBe(2);
  });

  it("keeps the raw text of an invalid mark (for the teacher) but no value", () => {
    const r = parseRecordIndex(docWithTable(HEADER, [row("8", "4.5")]), 5);
    expect(r.rows[0]?.mark.value).toBeNull();
    expect(r.rows[0]?.mark.raw).toBe("4.5");
  });

  it("reports no table when there is no Marks column", () => {
    expect(parseRecordIndex(docWithTable(["A", "B"], [["1", "2"]]), 5).tableFound).toBe(false);
    expect(parseRecordIndex({ text: "", pages: [{}] }, 5).tableFound).toBe(false);
  });

  it("gives each mark a box so the review screen can zoom to it", () => {
    const r = parseRecordIndex(docWithTable(HEADER, [row("8", "4")]), 5);
    expect(r.rows[0]?.mark.box).toBeDefined();
  });
});

describe("A4 test sheet", () => {
  const base = [
    { text: "Lab", x: 0.42, y: 0.05 },
    { text: "8", x: 0.48, y: 0.05 },
    { text: "1LL26CS001", x: 0.72, y: 0.1, w: 0.2 },
    { text: "4", x: 0.86, y: 0.03 },
    { text: "Write", x: 0.1, y: 0.4 },
    { text: "a", x: 0.2, y: 0.4 },
    { text: "program", x: 0.25, y: 0.4 },
    { text: "7", x: 0.15, y: 0.6 }, // a number in the body must never be taken as the mark
  ];

  it("reads lab (top middle), USN and circled mark (top right)", () => {
    const t = parseTestSheet(docWithTokens(base), 5);
    expect(t.lab.value).toBe(8);
    expect(t.usn.value).toBe("1LL26CS001");
    expect(t.mark.value).toBe(4);
  });

  it("joins a USN that OCR split into pieces", () => {
    const toks = base.filter((t) => t.text !== "1LL26CS001");
    toks.push({ text: "1LL26", x: 0.7, y: 0.1 }, { text: "CS001", x: 0.77, y: 0.1 });
    expect(parseTestSheet(docWithTokens(toks), 5).usn.value).toBe("1LL26CS001");
  });

  it("refuses to guess when there are two candidate marks in the corner", () => {
    const t = parseTestSheet(docWithTokens([...base, { text: "3", x: 0.8, y: 0.15 }]), 5);
    expect(t.mark.value).toBeNull();
    expect(t.mark.raw).toContain("|");
  });

  it("refuses to guess when there are two numbers at the top middle", () => {
    const t = parseTestSheet(docWithTokens([...base, { text: "9", x: 0.55, y: 0.05 }]), 5);
    expect(t.lab.value).toBeNull();
  });

  it("reports nothing (rather than a guess) when the corner is empty", () => {
    const t = parseTestSheet(docWithTokens(base.filter((x) => x.text !== "4")), 5);
    expect(t.mark.value).toBeNull();
    expect(t.mark.raw).toBe("");
  });

  it("passes through the reader's confidence", () => {
    const toks = base.map((t) => (t.text === "4" ? { ...t, conf: 0.42 } : t));
    expect(parseTestSheet(docWithTokens(toks), 5).mark.confidence).toBeCloseTo(0.42);
  });
});

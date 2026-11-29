/**
 * Builders for fake readings and fake Document AI documents, so every rule can
 * be tested without a network or a Google account.
 */
import type { DocAIDocument } from "@/lib/reader/layout";
import type { Expected, Field, Reading, RecordRow } from "@/lib/reader/types";

/** number field */
export const f = (value: number | null, raw: string, confidence = 0.98, overwrite = false): Field<number> => ({
  value,
  raw,
  confidence,
  overwrite,
});
/** string field (USN) */
export const fu = (value: string | null, raw: string, confidence = 0.98): Field<string> => ({ value, raw, confidence });

export const expTest = (over: Partial<Expected> = {}): Expected => ({
  kind: "TEST",
  labNumber: 8,
  usn: "1LL26CS001",
  maxMark: 5,
  history: new Map(),
  ...over,
});

export const expRecord = (over: Partial<Expected> = {}): Expected => ({
  kind: "RECORD",
  labNumber: 8,
  usn: "1LL26CS001",
  maxMark: 5,
  history: new Map([
    [1, 4],
    [2, 5],
    [3, 3],
    [4, 4],
    [5, 5],
    [6, 4],
    [7, 3],
  ]),
  ...over,
});

export function testReading(
  reader: Reading["reader"],
  o: { lab?: Field<number>; usn?: Field<string>; mark?: Field<number> } = {},
): Reading {
  return {
    reader,
    kind: "TEST",
    lab: o.lab ?? f(8, "8"),
    usn: o.usn ?? fu("1LL26CS001", "1LL26CS001"),
    mark: o.mark ?? f(4, "4"),
  };
}

export function recordReading(
  reader: Reading["reader"],
  o: { rows?: RecordRow[]; today?: Field<number>; tableFound?: boolean } = {},
): Reading {
  const history: [number, number][] = [
    [1, 4],
    [2, 5],
    [3, 3],
    [4, 4],
    [5, 5],
    [6, 4],
    [7, 3],
  ];
  const rows = o.rows ?? [
    ...history.map(([lab, m]) => ({ lab: f(lab, String(lab)), mark: f(m, String(m)) })),
    { lab: f(8, "8"), mark: o.today ?? f(4, "4") },
  ];
  return { reader, kind: "RECORD", tableFound: o.tableFound ?? true, rows };
}

/* ---- fake Document AI documents ---- */

type Tok = { text: string; x: number; y: number; w?: number; h?: number; conf?: number };

/** A document whose tokens sit at the given normalized positions. */
export function docWithTokens(toks: Tok[]): DocAIDocument {
  let text = "";
  const tokens = toks.map((t) => {
    const start = text.length;
    text += `${t.text} `;
    const w = t.w ?? 0.05;
    const h = t.h ?? 0.03;
    return {
      layout: {
        textAnchor: { textSegments: [{ startIndex: start, endIndex: start + t.text.length }] },
        confidence: t.conf ?? 0.97,
        boundingPoly: {
          normalizedVertices: [
            { x: t.x, y: t.y },
            { x: t.x + w, y: t.y },
            { x: t.x + w, y: t.y + h },
            { x: t.x, y: t.y + h },
          ],
        },
      },
    };
  });
  return { text, pages: [{ tokens }] };
}

/** A document with one table: header row + body rows of cell strings. */
export function docWithTable(header: string[], body: string[][], opts: { headerAsBody?: boolean; conf?: number } = {}): DocAIDocument {
  let text = "";
  const cell = (s: string, rowIdx: number, colIdx: number) => {
    const start = text.length;
    text += `${s}\n`;
    const x = 0.05 + colIdx * 0.15;
    const y = 0.1 + rowIdx * 0.05;
    return {
      layout: {
        textAnchor: { textSegments: [{ startIndex: start, endIndex: start + s.length }] },
        confidence: opts.conf ?? 0.97,
        boundingPoly: {
          normalizedVertices: [
            { x, y },
            { x: x + 0.14, y },
            { x: x + 0.14, y: y + 0.04 },
            { x, y: y + 0.04 },
          ],
        },
      },
    };
  };
  const headerRow = { cells: header.map((h, i) => cell(h, 0, i)) };
  const bodyRows = body.map((r, ri) => ({ cells: r.map((c, ci) => cell(c, ri + 1, ci)) }));
  const table = opts.headerAsBody ? { headerRows: [], bodyRows: [headerRow, ...bodyRows] } : { headerRows: [headerRow], bodyRows };
  return { text, pages: [{ tables: [table] }] };
}

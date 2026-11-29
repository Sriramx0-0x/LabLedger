/**
 * Turns a Document AI (Form Parser) result into our two known layouts.
 * Pure functions over a minimal structural type, so they can be unit-tested
 * with hand-built documents and no Google account.
 */
import { parseMark } from "./decide";
import type { Box, Field, RecordRead, RecordRow, TestRead } from "./types";

/* ---- the subset of the Document AI v1 Document we rely on ---- */
type Vertex = { x?: number | null; y?: number | null };
type TextAnchor = { textSegments?: { startIndex?: number | string | null; endIndex?: number | string | null }[] | null } | null;
type Layout = {
  textAnchor?: TextAnchor;
  confidence?: number | null;
  boundingPoly?: { normalizedVertices?: Vertex[] | null } | null;
} | null;
type Cell = { layout?: Layout };
type Row = { cells?: Cell[] | null };
type Table = { headerRows?: Row[] | null; bodyRows?: Row[] | null };
type Token = { layout?: Layout };
type Page = { tables?: Table[] | null; tokens?: Token[] | null };
export type DocAIDocument = { text?: string | null; pages?: Page[] | null };

export function textOf(doc: DocAIDocument, layout?: Layout): string {
  const segs = layout?.textAnchor?.textSegments ?? [];
  return segs.map((s) => (doc.text ?? "").slice(Number(s.startIndex ?? 0), Number(s.endIndex ?? 0))).join("");
}

export function boxOf(layout?: Layout): Box | undefined {
  const v = layout?.boundingPoly?.normalizedVertices ?? [];
  if (!v.length) return undefined;
  const xs = v.map((p) => p.x ?? 0);
  const ys = v.map((p) => p.y ?? 0);
  const x = Math.min(...xs);
  const y = Math.min(...ys);
  return { x, y, w: Math.max(...xs) - x, h: Math.max(...ys) - y };
}

const field = <T>(value: T | null, raw: string, confidence: number, box?: Box): Field<T> => ({ value, raw, confidence, box });

/* ---------------------------------------------------------------- RECORD: index page */

const MARKS_HEADER = /\bmarks?\b/i;
const LAB_HEADER = /^(lab|expt?|exp\.?|experiment|s\.?\s*no|sl\.?\s*no|no\.?|#)/i;

export function parseRecordIndex(doc: DocAIDocument, maxMark: number): RecordRead {
  for (const page of doc.pages ?? []) {
    for (const table of page.tables ?? []) {
      // Header may come back as a header row or as the first body row.
      const header = table.headerRows?.[0] ?? table.bodyRows?.[0];
      if (!header?.cells) continue;
      const titles = header.cells.map((c) => textOf(doc, c.layout).trim());
      const marksCol = titles.findIndex((t) => MARKS_HEADER.test(t));
      if (marksCol < 0) continue;
      const labColFound = titles.findIndex((t) => LAB_HEADER.test(t));
      const labCol = labColFound >= 0 ? labColFound : 0;
      const body = table.headerRows?.length ? (table.bodyRows ?? []) : (table.bodyRows ?? []).slice(1);

      const rows: RecordRow[] = body.map((r) => {
        const labCell = r.cells?.[labCol];
        const markCell = r.cells?.[marksCol];
        const labRaw = textOf(doc, labCell?.layout).trim();
        const markRaw = textOf(doc, markCell?.layout).trim();
        const labNum = /^\D*(\d{1,2})\D*$/.exec(labRaw);
        return {
          lab: field(labNum ? Number(labNum[1]) : null, labRaw, labCell?.layout?.confidence ?? 0, boxOf(labCell?.layout)),
          mark: field(parseMark(markRaw, maxMark), markRaw, markCell?.layout?.confidence ?? 0, boxOf(markCell?.layout)),
        };
      });
      return { kind: "RECORD", tableFound: true, rows };
    }
  }
  return { kind: "RECORD", tableFound: false, rows: [] };
}

/* ---------------------------------------------------------------- TEST: A4 sheet */

type Tok = { text: string; conf: number; box: Box; cx: number; cy: number };

const TOP = 0.24; // the header band of an A4 page (normalized height)
const USN = /^\d[A-Z]{2}\d{2}[A-Z]{2}\d{3}$/;

function tokens(doc: DocAIDocument): Tok[] {
  const out: Tok[] = [];
  for (const page of doc.pages ?? []) {
    for (const t of page.tokens ?? []) {
      const box = boxOf(t.layout);
      const text = textOf(doc, t.layout).trim();
      if (!box || !text) continue;
      out.push({ text, conf: t.layout?.confidence ?? 0, box, cx: box.x + box.w / 2, cy: box.y + box.h / 2 });
    }
  }
  return out;
}

const merge = (ts: Tok[]): Box | undefined => {
  if (!ts.length) return undefined;
  const x = Math.min(...ts.map((t) => t.box.x));
  const y = Math.min(...ts.map((t) => t.box.y));
  return { x, y, w: Math.max(...ts.map((t) => t.box.x + t.box.w)) - x, h: Math.max(...ts.map((t) => t.box.y + t.box.h)) - y };
};

export function parseTestSheet(doc: DocAIDocument, maxMark: number): TestRead {
  const all = tokens(doc);
  const topRight = all.filter((t) => t.cx > 0.58 && t.cy < TOP);
  const topMiddle = all.filter((t) => t.cx > 0.3 && t.cx < 0.7 && t.cy < TOP);

  // USN: tokens on the top right that together form a USN (OCR may split it).
  const usnToks = topRight.filter((t) => /^[0-9A-Za-z]+$/.test(t.text) && t.text.length >= 2);
  let usnTokens: Tok[] = [];
  for (let i = 0; i < usnToks.length && !usnTokens.length; i++) {
    for (let j = i; j < Math.min(usnToks.length, i + 4); j++) {
      const span = usnToks.slice(i, j + 1);
      if (USN.test(span.map((t) => t.text.toUpperCase()).join(""))) {
        usnTokens = span;
        break;
      }
    }
  }
  const usnRaw = usnTokens.map((t) => t.text).join("") || usnToks.map((t) => t.text).join(" ");
  const usn = field<string>(
    usnTokens.length ? usnRaw.toUpperCase() : null,
    usnRaw,
    usnTokens.length ? Math.min(...usnTokens.map((t) => t.conf)) : 0,
    merge(usnTokens),
  );

  // Mark: the lone number in the top-right corner that isn't part of the USN.
  // Every candidate is kept: more than one is a reason for review, never a guess.
  const markCands = topRight.filter((t) => !usnTokens.includes(t) && /^[()\d.,/½]+$/.test(t.text) && t.text.replace(/\D/g, "").length <= 2);
  const markTok = markCands.sort((a, b) => b.cx - a.cx || a.cy - b.cy)[0];
  const mark =
    markCands.length === 1 && markTok
      ? field(parseMark(markTok.text, maxMark), markTok.text, markTok.conf, markTok.box)
      : field<number>(null, markCands.map((t) => t.text).join(" | "), markCands.length ? 0.5 : 0, merge(markCands));

  // Lab number: a number in the top middle, optionally after "Lab"/"Exp".
  const labNums = topMiddle.filter((t) => /^\d{1,2}$/.test(t.text.replace(/[.:#-]/g, "")));
  const labTok = labNums.length === 1 ? labNums[0] : undefined;
  const lab = labTok
    ? field(Number(labTok.text.replace(/\D/g, "")), labTok.text, labTok.conf, labTok.box)
    : field<number>(null, labNums.map((t) => t.text).join(" | "), 0, merge(labNums));

  return { kind: "TEST", lab, usn, mark };
}

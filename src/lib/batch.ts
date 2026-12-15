import "server-only";
import type { Stream } from "@prisma/client";
import { db } from "./db";
import { type EntryLike, labScore, MARK_FIELDS, type StudentSummary, summarise } from "./marks";
import type { Box, Reading } from "./reader/types";

const SLUG_STREAM: Record<string, Stream> = { cse: "CSE", aiml: "CSE_AIML" };

/** "cse-a-1" → the batch row */
export async function batchFromSlug(slug: string, year: number) {
  const m = /^([a-z]+)-([a-z])-(\d)$/.exec(slug);
  if (!m) return null;
  const stream = SLUG_STREAM[m[1] ?? ""];
  if (!stream) return null;
  return db.batch.findFirst({
    where: { number: Number(m[3]), section: { stream, year, name: (m[2] ?? "").toUpperCase() } },
    include: { section: true },
  });
}

/** A photographed sheet the readers weren't certain about: waits for the teacher. */
export type ReviewItem = {
  sheetId: string;
  kind: "RECORD" | "TEST";
  guess: number | null; // the readers' best guess, pre-filled in the review dialog
  reasons: string[];
  focus: Box | null; // where the mark is on the photo, to zoom in
  seen: { reader: string; text: string }[]; // what each reader read, in plain words
};

export type LedgerCell = EntryLike & { entryId: string; score: number | null; reviews: ReviewItem[] };

type SheetLike = { id: string; kind: "RECORD" | "TEST"; readMark: number | null; reasons: string[]; focus: unknown; readings: unknown };

const READER_LABEL: Record<string, string> = { documentai: "Document AI", claude: "Claude", dev: "Dev reader" };

/** Plain-words summary of what each reader saw, for the review dialog. */
export function toReviewItem(sh: SheetLike): ReviewItem {
  const data = (sh.readings ?? {}) as { readings?: Reading[]; failures?: { reader: string; error: string }[] };
  const seen = (data.readings ?? []).map((r) => {
    if (r.kind === "TEST")
      return {
        reader: READER_LABEL[r.reader] ?? r.reader,
        text: `mark “${r.mark.raw || "–"}” (${Math.round(r.mark.confidence * 100)}%) · lab “${r.lab.raw || "–"}” · USN “${r.usn.raw || "–"}”${r.mark.overwrite ? " · looks overwritten" : ""}`,
      };
    const rows = r.rows.map((row) => `L${row.lab.raw || "?"}=${row.mark.raw || "–"}`).join(", ");
    return { reader: READER_LABEL[r.reader] ?? r.reader, text: r.tableFound ? `index rows: ${rows || "none"}` : "no index table found" };
  });
  for (const f of data.failures ?? []) seen.push({ reader: READER_LABEL[f.reader] ?? f.reader, text: `failed: ${f.error}` });
  return { sheetId: sh.id, kind: sh.kind, guess: sh.readMark, reasons: sh.reasons, focus: (sh.focus as Box | null) ?? null, seen };
}
export type LedgerRow = {
  id: string;
  usn: string;
  name: string;
  cells: Record<number, LedgerCell>;
  summary: StudentSummary;
};

export async function ledgerFor(batchId: string, subjectId: string, maxMark: number) {
  const [students, sessions] = await Promise.all([
    db.student.findMany({ where: { batchId }, orderBy: { usn: "asc" } }),
    db.labSession.findMany({
      where: { batchId, subjectId },
      orderBy: { labNumber: "asc" },
      include: { entries: { include: { sheets: { where: { status: "NEEDS_REVIEW" }, orderBy: { createdAt: "asc" } } } } },
    }),
  ]);

  const rows: LedgerRow[] = students.map((s) => {
    const cells: Record<number, LedgerCell> = {};
    const entries: EntryLike[] = [];
    for (const sess of sessions) {
      const e = sess.entries.find((x) => x.studentId === s.id);
      // A held lab with no entry for this student = absent.
      const like: EntryLike = {
        labNumber: sess.labNumber,
        present: e?.present ?? false,
        recordMark: e?.recordMark ?? null,
        testMark: e?.testMark ?? null,
        portalMark1: e?.portalMark1 ?? null,
        portalMark2: e?.portalMark2 ?? null,
        codeMark: e?.codeMark ?? null,
      };
      if (sess.status === "CLOSED" || e) entries.push(like);
      cells[sess.labNumber] = {
        ...like,
        entryId: e?.id ?? "",
        score: like.present ? labScore(like) : null,
        reviews: (e?.sheets ?? []).map(toReviewItem),
      };
    }
    return { id: s.id, usn: s.usn, name: s.name, cells, summary: summarise(entries, maxMark) };
  });

  const labs = sessions.map((s) => ({ id: s.id, labNumber: s.labNumber, status: s.status, locked: s.lockedAt != null }));
  return { rows, labs, students };
}

export { MARK_FIELDS };

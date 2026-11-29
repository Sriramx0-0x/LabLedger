/**
 * The safety rules. Pure function: readings in, decision out.
 *
 * A mark is ACCEPTED automatically only when EVERY check passes:
 *  - at least `requiredReaders` independent readers produced a reading
 *  - all of them read the same mark, a whole number 0..maxMark
 *  - every relevant field is above `minConfidence`, with no suspected overwriting
 *  - the lab number on the sheet is today's lab
 *  - TEST: the USN is the signed-in student's
 *  - RECORD: every earlier lab row that we can read matches what we already stored
 *
 * RETAKE is only used when the student can fix it themselves (wrong/old sheet,
 * page not found, not graded yet). Everything else that isn't certain is REVIEW:
 * the teacher sees it, highlighted, and decides. Nothing uncertain is ever saved silently.
 */
import type { Box, Decision, Expected, Field, ReaderFailure, Reading, RecordRead, TestRead } from "./types";

export type Policy = { requiredReaders: number; minConfidence: number };
export const DEFAULT_POLICY: Policy = { requiredReaders: 2, minConfidence: 0.85 };

const WHOLE = /^\s*(\d)\s*$/;

/** A mark is only valid as a single whole number written alone, 0..max. */
export function parseMark(raw: string, max: number): number | null {
  const m = WHOLE.exec(raw.replace(/[()[\]{}|]/g, ""));
  if (!m) return null;
  const n = Number(m[1]);
  return n >= 0 && n <= max ? n : null;
}

export function normalizeUsn(raw: string) {
  return raw.toUpperCase().replace(/[^A-Z0-9]/g, "");
}

const fmtField = (f: Field<unknown>) => (f.raw.trim() ? `“${f.raw.trim()}”` : "nothing");

export function decide(readings: Reading[], failures: ReaderFailure[], exp: Expected, policy: Policy = DEFAULT_POLICY): Decision {
  const reasons: string[] = [];
  const usable = readings.filter((r) => r.kind === exp.kind);
  for (const f of failures) reasons.push(`${label(f.reader)} couldn't read the photo (${f.error}).`);
  if (usable.length === 0)
    return {
      outcome: "RETAKE",
      mark: null,
      reasons,
      message: "Couldn't read the photo. Retake it flat, in good light, with the whole page in frame.",
    };

  const perReader = usable.map((r) => (r.kind === "RECORD" ? checkRecord(r, exp, policy) : checkTest(r as TestRead, exp, policy)));

  // A student-fixable problem that every reader agrees on → retake.
  const retakes = perReader.filter((p) => p.retake);
  if (retakes.length === perReader.length && retakes[0]?.retake)
    return { outcome: "RETAKE", mark: null, reasons: [...reasons, ...retakes.flatMap((p) => p.reasons)], message: retakes[0].retake };

  for (const p of perReader) reasons.push(...p.reasons);

  const marks = perReader.map((p) => p.mark);
  const agreed = marks.every((m) => m != null && m === marks[0]) ? (marks[0] as number) : null;
  if (agreed == null && marks.filter((m) => m != null).length > 1) {
    reasons.push(
      `The readers disagree on the mark: ${perReader.map((p, i) => `${label(usable[i]?.reader)} read ${p.markRaw}`).join(", ")}.`,
    );
  }
  if (usable.length < policy.requiredReaders) {
    reasons.push(
      failures.length
        ? `Only ${usable.length} of ${policy.requiredReaders} readers available, so it can't be auto-accepted.`
        : `Pilot mode: a teacher confirms every mark until the reader has proven itself (${usable.length} of ${policy.requiredReaders} readers needed for auto-accept).`,
    );
  }

  const best = agreed ?? marks.find((m) => m != null) ?? null;
  const focus = perReader.find((p) => p.focus)?.focus;
  const clean = reasons.length === 0 && agreed != null;
  if (clean) return { outcome: "ACCEPT", mark: agreed, reasons: [], message: `Recorded: ${agreed} / ${exp.maxMark}`, focus };
  return {
    outcome: "REVIEW",
    mark: best,
    reasons: dedupe(reasons),
    message: "Sent to your teacher for a quick check. Nothing more to do.",
    focus,
  };
}

/* ---------------------------------------------------------------- per layout */

type Check = { mark: number | null; markRaw: string; reasons: string[]; retake?: string; focus?: Box };

function checkMarkField(f: Field<number>, exp: Expected, policy: Policy, where: string): Check {
  const reasons: string[] = [];
  const parsed = parseMark(f.raw, exp.maxMark);
  if (!f.raw.trim())
    return { mark: null, markRaw: "nothing", reasons, retake: "No mark found. Ask your teacher to grade it first, then retake." };
  if (parsed == null) reasons.push(`${where} reads ${fmtField(f)}, which isn't a whole mark from 0 to ${exp.maxMark}.`);
  if (f.confidence < policy.minConfidence) reasons.push(`${where} is hard to read (${Math.round(f.confidence * 100)}% sure).`);
  if (f.overwrite) reasons.push(`${where} looks overwritten or corrected.`);
  return { mark: parsed, markRaw: fmtField(f), reasons, focus: f.box };
}

function checkTest(r: TestRead, exp: Expected, policy: Policy): Check {
  const reasons: string[] = [];
  // lab number (top middle)
  if (r.lab.value != null && r.lab.value !== exp.labNumber && r.lab.confidence >= policy.minConfidence) {
    return {
      mark: null,
      markRaw: fmtField(r.mark),
      reasons: [`Sheet is for Lab ${r.lab.value}, today is Lab ${exp.labNumber}.`],
      retake: `This test sheet is for Lab ${r.lab.value}, but today is Lab ${exp.labNumber}. Old sheets can't be submitted.`,
    };
  }
  if (r.lab.value == null) reasons.push(`Lab number (top middle) reads ${fmtField(r.lab)}.`);
  else if (r.lab.confidence < policy.minConfidence)
    reasons.push(`Lab number is hard to read (${Math.round(r.lab.confidence * 100)}% sure).`);

  // USN (top right): must be this student's
  const usn = normalizeUsn(r.usn.raw);
  if (!usn) reasons.push("No USN found at the top right.");
  else if (usn !== normalizeUsn(exp.usn)) reasons.push(`USN reads ${usn}, but the student is ${exp.usn}. Could be someone else's sheet.`);
  else if (r.usn.confidence < policy.minConfidence) reasons.push(`USN is hard to read (${Math.round(r.usn.confidence * 100)}% sure).`);

  const m = checkMarkField(r.mark, exp, policy, "The circled mark");
  if (m.retake) return { ...m, reasons: [...reasons, ...m.reasons] };
  return { mark: m.mark, markRaw: m.markRaw, reasons: [...reasons, ...m.reasons], focus: m.focus };
}

function checkRecord(r: RecordRead, exp: Expected, policy: Policy): Check {
  if (!r.tableFound || r.rows.length === 0)
    return {
      mark: null,
      markRaw: "nothing",
      reasons: ["No index table found on the photo."],
      retake: "Couldn't find the index table. Photograph the whole index page, flat and straight.",
    };

  const today = r.rows.filter((row) => row.lab.value === exp.labNumber);
  if (today.length === 0) {
    const highest = Math.max(...r.rows.map((row) => row.lab.value ?? 0));
    if (highest < exp.labNumber)
      return {
        mark: null,
        markRaw: "nothing",
        reasons: [`The index only goes up to Lab ${highest}.`],
        retake: `Lab ${exp.labNumber} isn't in your index yet. Ask your teacher to enter and sign it, then retake.`,
      };
    return { mark: null, markRaw: "nothing", reasons: [`Couldn't find the row for Lab ${exp.labNumber} in the index.`] };
  }
  const reasons: string[] = [];
  if (today.length > 1) reasons.push(`Lab ${exp.labNumber} appears ${today.length} times in the index.`);
  const row = today[0] as (typeof today)[number];
  if (row.lab.confidence < policy.minConfidence)
    reasons.push(`The lab number in that row is hard to read (${Math.round(row.lab.confidence * 100)}% sure).`);

  // Cross-check every earlier row we can read against what we already stored.
  const mismatches: string[] = [];
  for (const other of r.rows) {
    const n = other.lab.value;
    if (n == null || n >= exp.labNumber || !exp.history.has(n)) continue;
    const read = parseMark(other.mark.raw, exp.maxMark);
    if (read == null || other.mark.confidence < policy.minConfidence) continue; // unreadable old rows don't block
    const stored = exp.history.get(n);
    if (read !== stored) mismatches.push(`Lab ${n}: record shows ${read}, we have ${stored}`);
  }
  if (mismatches.length)
    reasons.push(
      `Earlier marks on this index don't match what's recorded (${mismatches.join("; ")}). ${mismatches.length >= 2 ? "Possibly someone else's record book." : "An old mark may have been changed."}`,
    );

  const m = checkMarkField(row.mark, exp, policy, `Lab ${exp.labNumber}'s mark`);
  if (m.retake) return { ...m, reasons: [...reasons, ...m.reasons] };
  return { mark: m.mark, markRaw: m.markRaw, reasons: [...reasons, ...m.reasons], focus: m.focus };
}

/* ---------------------------------------------------------------- helpers */

function label(r?: string) {
  return r === "documentai" ? "Document AI" : r === "claude" ? "Claude" : "Dev reader";
}

function dedupe(xs: string[]) {
  return [...new Set(xs)];
}

/**
 * Shared shapes for reading marks off photographed sheets.
 *
 * Two layouts, both fixed (see docs/mark-reading.md):
 *  RECORD: the record book's index page: a table, one row per lab, columns
 *          Lab no · Lab name · Start date · End date · Marks · Signature.
 *          We read only Lab no + Marks.
 *  TEST:   an A4 test sheet: mark inside a circle top-right, USN top-right,
 *          lab number top-middle.
 */

export type SheetKind = "RECORD" | "TEST";

/** Normalized box on the photo (0..1), used to zoom the teacher's review view. */
export type Box = { x: number; y: number; w: number; h: number };

/** One field as a reader saw it. `value` is null when it couldn't be read cleanly. */
export type Field<T> = {
  value: T | null;
  raw: string; // exactly what was read, for the audit trail
  confidence: number; // 0..1
  overwrite?: boolean; // reader suspects a correction / overwriting
  box?: Box;
};

export type RecordRow = { lab: Field<number>; mark: Field<number> };

export type RecordRead = { kind: "RECORD"; tableFound: boolean; rows: RecordRow[] };
export type TestRead = { kind: "TEST"; lab: Field<number>; usn: Field<string>; mark: Field<number> };

export type ReaderName = "documentai" | "claude" | "dev";
export type Reading = (RecordRead | TestRead) & { reader: ReaderName };
export type ReaderFailure = { reader: ReaderName; error: string };

/** What we already know, which the photo must agree with. */
export type Expected = {
  kind: SheetKind;
  labNumber: number;
  usn: string;
  maxMark: number;
  /** marks already stored for this student's earlier labs of this subject, by lab number (RECORD cross-check) */
  history: Map<number, number>;
};

export type Outcome = "ACCEPT" | "REVIEW" | "RETAKE";

export type Decision = {
  outcome: Outcome;
  /** the mark to store (ACCEPT) or the best guess to pre-fill the teacher's review */
  mark: number | null;
  /** teacher-facing reasons (empty on a clean ACCEPT) */
  reasons: string[];
  /** student-facing message */
  message: string;
  focus?: Box;
};

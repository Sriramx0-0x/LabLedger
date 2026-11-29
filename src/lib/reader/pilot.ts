/**
 * Pilot evidence: in pilot mode a teacher confirms every mark, so each decision
 * is a labelled example. This replays the stored readings through the safety
 * rules as if the switched-on readers alone were trusted (requiredReaders = 1),
 * and compares what auto-accept WOULD have saved with what the teacher decided.
 */
import { decide } from "./decide";
import type { Expected, ReaderFailure, Reading } from "./types";

export type DecidedSheet = {
  readings: Reading[];
  failures: ReaderFailure[];
  expected: Expected;
  /** the teacher's final mark, or null if the teacher asked for a retake */
  final: number | null;
};

export type PilotStats = {
  decided: number;
  wouldAccept: number;
  /** would have saved a mark different from the teacher's: must be 0 before auto-accept is enabled */
  wouldAcceptWrong: number;
  /** teacher asked for a retake, but the reader would have accepted the photo */
  wouldAcceptRejected: number;
  /** the reader's own value for the mark matched the teacher's final mark */
  readerMatchedTeacher: number;
  minConfidence: number;
  examples: { final: number | null; would: number | null; reasons: string[] }[];
};

export function evaluatePilot(items: DecidedSheet[], minConfidence = 0.85): PilotStats {
  const stats: PilotStats = {
    decided: items.length,
    wouldAccept: 0,
    wouldAcceptWrong: 0,
    wouldAcceptRejected: 0,
    readerMatchedTeacher: 0,
    minConfidence,
    examples: [],
  };
  for (const it of items) {
    const d = decide(it.readings, it.failures, it.expected, { requiredReaders: 1, minConfidence });
    const readerMark = d.mark;
    if (readerMark != null && readerMark === it.final) stats.readerMatchedTeacher++;
    if (d.outcome !== "ACCEPT") continue;
    stats.wouldAccept++;
    if (it.final == null) {
      stats.wouldAcceptRejected++;
      stats.examples.push({ final: null, would: d.mark, reasons: ["teacher asked for a retake"] });
    } else if (d.mark !== it.final) {
      stats.wouldAcceptWrong++;
      stats.examples.push({ final: it.final, would: d.mark, reasons: [] });
    }
  }
  return stats;
}

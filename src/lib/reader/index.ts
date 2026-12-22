import "server-only";
/**
 * Reads one sheet photo with every configured reader (in parallel), then
 * applies the safety rules in decide.ts.
 *
 * Production: Document AI + Claude, both required to agree for an auto-accept.
 * Local dev without keys: a clearly-labelled dev reader so the flow can be
 * exercised. It never runs when a real reader is configured, or in production:
 * there, no reader means every photo goes to the teacher.
 */
import { claudeConfigured, readWithClaude } from "./claude";
import { DEFAULT_POLICY, decide, type Policy } from "./decide";
import { documentAiConfigured, readWithDocumentAi } from "./document-ai";
import type { Decision, Expected, ReaderFailure, Reading } from "./types";

export type ReadResult = Decision & { readings: Reading[]; failures: ReaderFailure[] };

export const usingDevReader = !documentAiConfigured && !claudeConfigured && process.env.NODE_ENV !== "production";

/** How many real readers are switched on (Document AI and/or Claude). */
export const configuredReaders = Number(documentAiConfigured) + Number(claudeConfigured);

/**
 * READER_REQUIRED = readers that must agree before a mark is saved automatically.
 * With Google alone and READER_REQUIRED=2 (the default) nothing is auto-accepted:
 * pilot mode, where a teacher confirms every mark and each decision becomes evidence
 * (see `pnpm reader:report`). Set READER_REQUIRED=1 only once that evidence is clean.
 */
export const policy: Policy = {
  requiredReaders: Number(process.env.READER_REQUIRED ?? DEFAULT_POLICY.requiredReaders),
  minConfidence: Number(process.env.READER_MIN_CONFIDENCE ?? DEFAULT_POLICY.minConfidence),
};

/** Dev/test only: force the dev reader's outcome. Ignored when a real reader is configured or in production. */
export type DevHint = "accept" | "review" | "retake";

export async function readSheet(
  image: Buffer,
  mimeType: "image/jpeg" | "image/png",
  exp: Expected,
  devHint?: DevHint,
  policyOverride?: Partial<Policy>,
): Promise<ReadResult> {
  const pol = { ...policy, ...policyOverride };
  const jobs: Promise<Reading>[] = [];
  const names: ReaderFailure["reader"][] = [];
  if (documentAiConfigured) {
    jobs.push(readWithDocumentAi(image, mimeType, exp.kind, exp.maxMark));
    names.push("documentai");
  }
  if (claudeConfigured) {
    jobs.push(readWithClaude(image, mimeType, exp.kind, exp.maxMark));
    names.push("claude");
  }
  if (usingDevReader) {
    const dev = devReading(exp, devHint);
    // "review" simulates two readers that disagree, so the whole review path can be exercised locally.
    const readings = devHint === "review" ? [dev, devReading(exp, "review-b")] : [dev];
    return { ...decide(readings, [], exp, { ...pol, requiredReaders: readings.length }), readings, failures: [] };
  }

  if (!jobs.length) throw new Error("No mark reader is configured"); // the upload route sends it to the teacher

  const settled = await Promise.allSettled(jobs);
  const readings: Reading[] = [];
  const failures: ReaderFailure[] = [];
  settled.forEach((s, i) => {
    if (s.status === "fulfilled") readings.push(s.value);
    else failures.push({ reader: names[i] ?? "dev", error: s.reason instanceof Error ? s.reason.message.slice(0, 160) : "failed" });
  });
  return { ...decide(readings, failures, exp, pol), readings, failures };
}

/** DEV ONLY: pretends the sheet is perfect, so the UI can be exercised without keys. */
function devReading(exp: Expected, hint: DevHint | "review-b" = "accept"): Reading {
  const mark = hint === "review-b" ? 1 : 4; // deterministic, so tests and screenshots are repeatable
  if (hint === "retake" && exp.kind === "TEST")
    return {
      reader: "dev",
      kind: "TEST",
      lab: { value: exp.labNumber - 1, raw: String(exp.labNumber - 1), confidence: 0.99 },
      usn: { value: exp.usn, raw: exp.usn, confidence: 0.99 },
      mark: { value: 4, raw: "4", confidence: 0.99 },
    };
  if (exp.kind === "TEST")
    return {
      reader: "dev",
      kind: "TEST",
      lab: { value: exp.labNumber, raw: String(exp.labNumber), confidence: 0.99 },
      usn: { value: exp.usn, raw: exp.usn, confidence: 0.99 },
      mark: { value: mark, raw: String(mark), confidence: 0.99, box: { x: 0.78, y: 0.04, w: 0.12, h: 0.08 } },
    };
  return {
    reader: "dev",
    kind: "RECORD",
    tableFound: true,
    rows: [
      ...[...exp.history.entries()].map(([lab, m]) => ({
        lab: { value: lab, raw: String(lab), confidence: 0.99 },
        mark: { value: m, raw: String(m), confidence: 0.99 },
      })),
      {
        lab: { value: exp.labNumber, raw: String(exp.labNumber), confidence: 0.99 },
        mark: { value: mark, raw: String(mark), confidence: 0.99, box: { x: 0.7, y: 0.5, w: 0.1, h: 0.05 } },
      },
    ],
  };
}

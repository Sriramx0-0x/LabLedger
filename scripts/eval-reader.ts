/**
 * Accuracy evaluation on REAL photos. Run before turning auto-accept on, and on
 * every change to the reader:
 *
 *   pnpm eval:reader                 (uses dataset/labels.json)
 *   pnpm eval:reader path/to/labels.json
 *
 * dataset/ is git-ignored (student data). labels.json: an array of
 *   {
 *     "file": "test/IMG_0012.jpg",          // relative to the labels file
 *     "kind": "TEST" | "RECORD",
 *     "lab": 8,                             // today's lab number for this photo
 *     "usn": "1LL26CS001",                  // the student who submitted it
 *     "history": { "1": 4, "2": 5 },         // RECORD only: marks already stored for earlier labs
 *     "truth": 4 | null,                    // the true mark, labelled by TWO people; null = no valid mark
 *     "expect": "ACCEPT" | "REVIEW" | "RETAKE"  // optional: e.g. RETAKE for an old sheet
 *   }
 *
 * It judges the readers that are switched on, on their own (during the pilot that is
 * Google Document AI alone): every "ACCEPT" here is what auto-accept WOULD do.
 * The one number that matters: WRONG AUTO-ACCEPTS. It must be 0, or the script fails.
 */
import { readFile } from "node:fs/promises";
import path from "node:path";
import { configuredReaders, readSheet, usingDevReader } from "@/lib/reader";
import type { Outcome, SheetKind } from "@/lib/reader/types";

type Label = {
  file: string;
  kind: SheetKind;
  lab: number;
  usn: string;
  history?: Record<string, number>;
  truth: number | null;
  expect?: Outcome;
};

async function main() {
  const labelsPath = path.resolve(process.argv[2] ?? "dataset/labels.json");
  if (usingDevReader) {
    console.error("No real reader configured (DOCAI_* / ANTHROPIC_API_KEY). The dev reader can't be evaluated.");
    process.exit(2);
  }
  const labels = JSON.parse(await readFile(labelsPath, "utf8")) as Label[];
  const base = path.dirname(labelsPath);
  const rows: { file: string; truth: number | null; outcome: Outcome; mark: number | null; ok: boolean; reasons: string[] }[] = [];

  for (const [i, l] of labels.entries()) {
    const image = await readFile(path.join(base, l.file));
    const mime = /\.png$/i.test(l.file) ? "image/png" : "image/jpeg";
    const r = await readSheet(image, mime, {
      kind: l.kind,
      labNumber: l.lab,
      usn: l.usn,
      maxMark: 5,
      history: new Map(Object.entries(l.history ?? {}).map(([k, v]) => [Number(k), v])),
    }, undefined, { requiredReaders: configuredReaders }); // "would these readers alone be safe to trust?"
    // "ok" = the outcome is safe and useful:
    //  ACCEPT is ok only with the exact true mark; REVIEW/RETAKE are always safe
    //  (they may still be counted as "unnecessary" below).
    const wrongAccept = r.outcome === "ACCEPT" && r.mark !== l.truth;
    const expectMiss = l.expect && l.expect !== r.outcome;
    rows.push({ file: l.file, truth: l.truth, outcome: r.outcome, mark: r.mark, ok: !wrongAccept && !expectMiss, reasons: r.reasons });
    process.stdout.write(`\r${i + 1}/${labels.length}`);
  }
  process.stdout.write("\n\n");

  const n = rows.length;
  const accepted = rows.filter((r) => r.outcome === "ACCEPT");
  const wrong = accepted.filter((r) => r.mark !== r.truth);
  const review = rows.filter((r) => r.outcome === "REVIEW");
  const retake = rows.filter((r) => r.outcome === "RETAKE");
  const pct = (k: number) => `${((k / Math.max(n, 1)) * 100).toFixed(1)}%`;

  console.log("Photos evaluated        ", n);
  console.log("Auto-accepted           ", accepted.length, pct(accepted.length));
  console.log("  └ WRONG auto-accepts  ", wrong.length, wrong.length ? "  ✗ MUST BE 0" : "  ✓");
  console.log("Sent to teacher review  ", review.length, pct(review.length));
  console.log("Asked student to retake ", retake.length, pct(retake.length));
  if (accepted.length && !wrong.length) {
    // "rule of three": with 0 errors in N trials, the true error rate is below 3/N at 95% confidence
    console.log(`\nWith 0 wrong in ${accepted.length} auto-accepts, the true error rate is < ${((3 / accepted.length) * 100).toFixed(2)}% (95% confidence).`);
  }
  const misses = rows.filter((r) => !r.ok);
  if (misses.length) {
    console.log("\nProblems:");
    for (const m of misses) console.log(`  ${m.file}: truth ${m.truth} → ${m.outcome} ${m.mark ?? ""} ${m.reasons.join(" | ")}`);
  }
  process.exit(wrong.length ? 1 : 0);
}

void main();

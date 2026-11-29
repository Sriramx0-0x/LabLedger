/**
 * Pilot report: is Google Document AI alone safe to trust yet?
 *
 *   pnpm reader:report
 *
 * Uses every sheet a teacher has decided on (accept / edit / retake). Read-only.
 * Turn auto-accept on (READER_REQUIRED=1) only when WRONG is 0 over a large number
 * of marks: with 0 wrong in N, the true error rate is below 3/N at 95% confidence.
 */
import { PrismaClient } from "@prisma/client";
import { evaluatePilot } from "@/lib/reader/pilot";
import type { ReaderFailure, Reading } from "@/lib/reader/types";

const db = new PrismaClient();

async function main() {
  const sheets = await db.sheet.findMany({
    where: { decidedBy: { not: null }, NOT: { decidedBy: "auto" }, readings: { not: { equals: null } } },
    include: { entry: { include: { student: true, session: { include: { subject: true } } } } },
  });

  const items = [];
  for (const s of sheets) {
    const data = (s.readings ?? {}) as { readings?: Reading[]; failures?: ReaderFailure[] };
    const readings = (data.readings ?? []).filter((r) => r.reader !== "dev"); // only real readers count as evidence
    if (!readings.length) continue;
    const { session, student } = s.entry;
    const earlier = await db.labEntry.findMany({
      where: { studentId: student.id, session: { subjectId: session.subjectId, labNumber: { lt: session.labNumber } } },
      include: { session: { select: { labNumber: true } } },
    });
    items.push({
      readings,
      failures: data.failures ?? [],
      expected: {
        kind: s.kind,
        labNumber: session.labNumber,
        usn: student.usn,
        maxMark: session.subject.maxMark,
        history: new Map(earlier.filter((e) => e.recordMark != null).map((e) => [e.session.labNumber, e.recordMark as number])),
      },
      final: s.status === "ACCEPTED" ? s.readMark : null,
    });
  }

  const r = evaluatePilot(items, Number(process.env.READER_MIN_CONFIDENCE ?? 0.85));
  const pct = (k: number) => `${((k / Math.max(r.decided, 1)) * 100).toFixed(1)}%`;
  console.log("Pilot evidence (teacher-decided sheets with real readings)\n");
  console.log("Sheets decided by a teacher        ", r.decided);
  console.log("Reader's mark matched the teacher   ", r.readerMatchedTeacher, pct(r.readerMatchedTeacher));
  console.log("Would have been auto-accepted       ", r.wouldAccept, pct(r.wouldAccept));
  console.log("  └ WRONG mark would have been saved", r.wouldAcceptWrong, r.wouldAcceptWrong ? "  ✗ not ready" : "  ✓");
  console.log("  └ teacher wanted a retake instead ", r.wouldAcceptRejected);
  if (r.wouldAccept && !r.wouldAcceptWrong && !r.wouldAcceptRejected) {
    console.log(`\n0 wrong in ${r.wouldAccept}: true error rate < ${((3 / r.wouldAccept) * 100).toFixed(2)}% (95% confidence).`);
  }
  if (r.examples.length) {
    console.log("\nCases to look at:");
    for (const e of r.examples) console.log(`  teacher ${e.final ?? "retake"} vs reader ${e.would} ${e.reasons.join(" ")}`);
  }
  await db.$disconnect();
}

void main();

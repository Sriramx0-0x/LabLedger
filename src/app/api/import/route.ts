import { randomBytes } from "node:crypto";
import { NextResponse } from "next/server";
import Papa from "papaparse";
import { db } from "@/lib/db";
import { MARK_FIELDS, type MarkField } from "@/lib/marks";
import { getSession } from "@/lib/session";
import { batchForSubject } from "@/lib/teacher";

const COLUMN: Record<string, MarkField | "present"> = {
  record: "recordMark",
  test: "testMark",
  "test paper": "testMark",
  observation: "portalMark1",
  obs: "portalMark1",
  viva: "portalMark2",
  present: "present",
};

/** Imports the same CSV layout /api/export produces. Unknown USNs are skipped, never created. */
export async function POST(req: Request) {
  const session = await getSession();
  if (!session || session.role === "STUDENT") return NextResponse.json({ error: "Not allowed" }, { status: 403 });

  const form = await req.formData();
  const file = form.get("file");
  const subjectId = String(form.get("subject") ?? "");
  const batchId = String(form.get("batch") ?? "");
  if (!(file instanceof File) || file.size > 2_000_000) return NextResponse.json({ error: "Attach a CSV under 2 MB" }, { status: 400 });

  const teacher = await db.teacher.findUnique({ where: { userId: session.userId }, include: { subjects: true } });
  if (!teacher || (session.role !== "ADMIN" && !teacher.subjects.some((s) => s.subjectId === subjectId)))
    return NextResponse.json({ error: "Not your subject" }, { status: 403 });
  const subject = await db.subject.findUniqueOrThrow({ where: { id: subjectId } });

  const parsed = Papa.parse<Record<string, string>>(await file.text(), { header: true, skipEmptyLines: true });
  if (parsed.errors.length) return NextResponse.json({ error: `CSV error on row ${parsed.errors[0]?.row}` }, { status: 400 });

  // "Lab 3 Record" → { lab: 3, field: "recordMark" }
  const cols = (parsed.meta.fields ?? [])
    .map((h) => {
      const m = /^lab\s*(\d+)\s+(.+)$/i.exec(h.trim());
      const field = m ? COLUMN[(m[2] ?? "").trim().toLowerCase()] : undefined;
      return m && field ? { header: h, lab: Number(m[1]), field } : null;
    })
    .filter((c): c is NonNullable<typeof c> => c !== null && c.lab >= 1 && c.lab <= subject.labCount);
  if (!cols.length) return NextResponse.json({ error: "No “Lab N Record/Test/Observation/Viva” columns found" }, { status: 400 });

  // The batchId came from the browser: it must exist and be the year that takes this subject.
  if (!(await batchForSubject(batchId, subject)))
    return NextResponse.json({ error: "That batch doesn't take this subject" }, { status: 400 });

  const students = await db.student.findMany({ where: { batchId } });
  const byUsn = new Map(students.map((s) => [s.usn.toUpperCase(), s]));
  const skipped: string[] = [];
  const labNumbers = [...new Set(cols.map((c) => c.lab))];

  // Phase 1: CHECK every row before touching the database. One bad cell anywhere
  // rejects the whole file, so a failed import never leaves half the marks saved.
  type Row = { studentId: string; labNumber: number; data: Partial<Record<MarkField, number | null>> & { present?: boolean } };
  const planned: Row[] = [];
  for (const row of parsed.data) {
    const usn = (row.USN ?? row.usn ?? "").trim().toUpperCase();
    const student = byUsn.get(usn);
    if (!student) {
      if (usn) skipped.push(usn);
      continue;
    }
    for (const labNumber of labNumbers) {
      const data: Row["data"] = {};
      for (const c of cols.filter((x) => x.lab === labNumber)) {
        const raw = (row[c.header] ?? "").trim();
        if (c.field === "present") data.present = /^(y|yes|1|true|p)$/i.test(raw);
        else {
          const n = raw === "" ? null : Number(raw);
          if (n != null && (Number.isNaN(n) || n < 0 || n > subject.maxMark))
            return NextResponse.json(
              { error: `${usn} Lab ${labNumber}: “${raw}” isn't a mark out of ${subject.maxMark}. Nothing was imported.` },
              { status: 400 },
            );
          data[c.field] = n;
        }
      }
      planned.push({ studentId: student.id, labNumber, data });
    }
  }

  // Phase 2: SAVE everything in one transaction: all of it lands, or none of it does
  // (marks and their audit entries included).
  let updated = 0;
  await db.$transaction(
    async (tx) => {
      const sessions = new Map<number, string>();
      for (const labNumber of labNumbers) {
        const s = await tx.labSession.upsert({
          where: { subjectId_batchId_labNumber: { subjectId, batchId, labNumber } },
          create: {
            subjectId,
            batchId,
            labNumber,
            teacherId: teacher.id,
            status: "CLOSED",
            closedAt: new Date(),
            secret: randomBytes(32).toString("hex"),
          },
          update: {},
        });
        sessions.set(labNumber, s.id);
      }

      for (const { studentId, labNumber, data } of planned) {
        const hasMark = MARK_FIELDS.some((f) => data[f] != null);
        const sessionId = sessions.get(labNumber) as string;
        const existing = await tx.labEntry.findUnique({ where: { sessionId_studentId: { sessionId, studentId } } });
        if (!existing && !hasMark && !data.present) continue;
        const entry = await tx.labEntry.upsert({
          where: { sessionId_studentId: { sessionId, studentId } },
          create: { sessionId, studentId, present: data.present ?? hasMark, ...data },
          update: data,
        });
        const edits = MARK_FIELDS.filter((f) => f in data && (existing?.[f] ?? null) !== (data[f] ?? null)).map((f) => ({
          entryId: entry.id,
          teacherId: teacher.id,
          field: `${f} (csv)`,
          oldValue: existing?.[f] ?? null,
          newValue: data[f] ?? null,
        }));
        if (edits.length) await tx.markEdit.createMany({ data: edits });
        updated++;
      }
    },
    // a full class × 12 labs is a few hundred writes: allow more than the 5 s default
    { timeout: 60_000, maxWait: 10_000 },
  );

  return NextResponse.json({ updated, skipped });
}

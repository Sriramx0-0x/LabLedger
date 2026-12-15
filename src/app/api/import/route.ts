import { randomBytes } from "node:crypto";
import { NextResponse } from "next/server";
import Papa from "papaparse";
import { z } from "zod";
import { authzResponse, currentTeacher, teacherSubjectBatch } from "@/lib/authz";
import { db } from "@/lib/db";
import { MARK_FIELDS, type MarkField } from "@/lib/marks";
import { hit, RULES, waitText } from "@/lib/rate-limit";
import { clientIp } from "@/lib/request";
import { checkCsvText, readFormLimited, UploadError } from "@/lib/uploads";
import { Id, markTextFor, parseOr400 } from "@/lib/validation";

const Fields = z.object({ subject: Id, batch: Id });

const COLUMN: Record<string, MarkField | "present"> = {
  record: "recordMark",
  test: "testMark",
  "test paper": "testMark",
  observation: "portalMark1",
  obs: "portalMark1",
  viva: "portalMark2",
  code: "codeMark",
  "c program": "codeMark",
  present: "present",
};

/** Imports a CSV with "Lab N Record/Test/Observation/Viva" columns (/api/export now writes .xlsx). Unknown USNs are skipped, never created. */
export async function POST(req: Request) {
  // Check the caller BEFORE reading the upload, so a stranger can't make us parse a 2 MB body.
  let me: Awaited<ReturnType<typeof currentTeacher>>;
  try {
    me = await currentTeacher();
  } catch (e) {
    return authzResponse(e);
  }
  const rl = hit(`csv:${me.teacher.id}`, RULES.csvImport);
  if (!rl.ok)
    return NextResponse.json(
      { error: `Too many imports. Try again in ${waitText(rl.retryAfterSec)}.` },
      { status: 429, headers: { "Retry-After": String(rl.retryAfterSec) } },
    );

  let form: FormData;
  try {
    form = await readFormLimited(req, 2_100_000); // 2 MB CSV + form fields, counted as it streams in
  } catch (e) {
    if (e instanceof UploadError) return NextResponse.json({ error: e.message }, { status: e.status });
    throw e;
  }
  const file = form.get("file");
  const f = parseOr400(Fields, { subject: form.get("subject"), batch: form.get("batch") });
  if (f instanceof NextResponse) return f;
  const { subject: subjectId, batch: batchId } = f;
  if (!(file instanceof File) || file.size > 2_000_000) return NextResponse.json({ error: "Attach a CSV under 2 MB" }, { status: 400 });

  // Who you are, your subject, and a batch of the right year: all checked in one place.
  let ctx: Awaited<ReturnType<typeof teacherSubjectBatch>>;
  try {
    ctx = await teacherSubjectBatch(subjectId, batchId);
  } catch (e) {
    return authzResponse(e);
  }
  const { teacher, subject } = ctx;

  const text = await file.text();
  try {
    checkCsvText(text, 2000); // a class is ~70 rows; 2000 leaves room and stops absurd files
  } catch (e) {
    if (e instanceof UploadError) return NextResponse.json({ error: e.message }, { status: e.status });
    throw e;
  }
  const parsed = Papa.parse<Record<string, string>>(text, { header: true, skipEmptyLines: true });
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
          // Same rule as the mark form: a whole number (code: one decimal allowed; never "1e0", "0x3"), then the range.
          const m = raw === "" ? null : markTextFor(c.field).safeParse(raw);
          const n = m === null ? null : m.success ? m.data : Number.NaN;
          if (n != null && (Number.isNaN(n) || n > subject.maxMark))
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

  // A locked lab's marks are final: refuse the whole file (the DB trigger would too).
  const locked = await db.labSession.findMany({
    where: { subjectId, batchId, labNumber: { in: labNumbers }, lockedAt: { not: null } },
    select: { labNumber: true },
  });
  if (locked.length)
    return NextResponse.json(
      { error: `Lab ${locked.map((l) => l.labNumber).join(", ")} is locked. Nothing was imported.` },
      { status: 409 },
    );

  const ip = await clientIp(req.headers);
  const reason = `CSV import (${file.name.replace(/[^\w.\- ]/g, "").slice(0, 80) || "file"})`;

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
          reason,
          ip,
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

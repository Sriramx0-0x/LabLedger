"use server";
import { randomBytes } from "node:crypto";
import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { z } from "zod";
// Every action below starts with an authz helper (src/lib/authz.ts): it checks who
// is signed in BEFORE any query about the request, then checks ownership.
import { AuthzError, teacherLab, teacherLabStudent, teacherSheet, teacherSubjectBatch } from "@/lib/authz";
import { db } from "@/lib/db";
import { MARK_FIELDS } from "@/lib/marks";
import { safeLocalPath } from "@/lib/safe-redirect";
import { formFields, Id, OptionalMark } from "@/lib/validation";

const StartLab = z.object({
  subjectId: Id,
  batchId: Id,
  labNumber: z.coerce.number().int().min(1).max(30),
});

/** Opens (or re-opens) the session for one lab of one batch, then shows the QR screen. */
export async function startLab(formData: FormData) {
  const { subjectId, batchId, labNumber } = StartLab.parse(formFields(formData, ["subjectId", "batchId", "labNumber"]));
  const { teacher, subject } = await teacherSubjectBatch(subjectId, batchId);
  if (labNumber > subject.labCount) throw new Error("Lab number out of range");

  // One live lab per batch at a time.
  await db.labSession.updateMany({
    where: { batchId, status: "OPEN", NOT: { labNumber, subjectId } },
    data: { status: "CLOSED", closedAt: new Date() },
  });
  const session = await db.labSession.upsert({
    where: { subjectId_batchId_labNumber: { subjectId, batchId, labNumber } },
    create: { subjectId, batchId, labNumber, teacherId: teacher.id, secret: randomBytes(32).toString("hex") },
    update: { status: "OPEN", closedAt: null, lastHeartbeat: new Date(), secret: randomBytes(32).toString("hex") },
  });
  redirect(`/teacher/session/${session.id}`);
}

const Mark = OptionalMark;
const UpdateEntry = z.object({
  sessionId: Id,
  studentId: Id,
  present: z.enum(["on", "off"]).optional(),
  recordMark: Mark,
  testMark: Mark,
  portalMark1: Mark,
  portalMark2: Mark,
});

export type EntryState = { ok?: boolean; error?: string } | undefined;

/** Teacher override of a student's lab entry, written to the audit log. */
export async function updateEntry(_prev: EntryState, formData: FormData): Promise<EntryState> {
  const parsed = UpdateEntry.safeParse(
    formFields(formData, ["sessionId", "studentId", "present", "recordMark", "testMark", "portalMark1", "portalMark2"]),
  );
  if (!parsed.success) return { error: "Marks must be whole numbers." };
  const { sessionId, studentId, present, ...marks } = parsed.data;
  let ctx: Awaited<ReturnType<typeof teacherLabStudent>>;
  try {
    ctx = await teacherLabStudent(sessionId, studentId);
  } catch (e) {
    if (e instanceof AuthzError) return { error: e.message };
    throw e;
  }
  const { teacher, lab: session } = ctx;

  for (const f of MARK_FIELDS) {
    const v = marks[f];
    if (v != null && v > session.subject.maxMark) return { error: `Marks are out of ${session.subject.maxMark}.` };
  }

  const isPresent = present === "on";
  // One transaction: the mark change and its audit entries are saved together or not at all,
  // so a mark can never change without a record of who changed it.
  await db.$transaction(async (tx) => {
    const before = await tx.labEntry.findUnique({ where: { sessionId_studentId: { sessionId, studentId } } });
    const entry = await tx.labEntry.upsert({
      where: { sessionId_studentId: { sessionId, studentId } },
      create: { sessionId, studentId, present: isPresent, ...marks },
      update: { present: isPresent, ...marks },
    });

    const edits: { entryId: string; teacherId: string; field: string; oldValue: number | null; newValue: number | null }[] =
      MARK_FIELDS.filter((f) => (before?.[f] ?? null) !== marks[f]).map((f) => ({
        entryId: entry.id,
        teacherId: teacher.id,
        field: f,
        oldValue: before?.[f] ?? null,
        newValue: marks[f],
      }));
    if ((before?.present ?? false) !== isPresent)
      edits.push({
        entryId: entry.id,
        teacherId: teacher.id,
        field: "present",
        oldValue: before?.present ? 1 : 0,
        newValue: isPresent ? 1 : 0,
      });
    if (edits.length) await tx.markEdit.createMany({ data: edits });
  });

  revalidatePath("/teacher", "layout");
  return { ok: true };
}

export async function closeLab(formData: FormData) {
  const id = Id.parse(formData.get("sessionId"));
  await teacherLab(id);
  await db.labSession.update({ where: { id }, data: { status: "CLOSED", closedAt: new Date() } });
  redirect(safeLocalPath(formData.get("back"), "/teacher"));
}

const Review = z.object({
  sheetId: Id,
  action: z.enum(["accept", "edit", "reject"]),
  mark: z.coerce.number().int().min(0).max(100).optional(),
  note: z.string().trim().max(200).optional(),
});

export type ReviewResult = { ok: true } | { ok: false; error: string };

/**
 * Teacher decision on a sheet the readers weren't certain about.
 *  accept: store the reader's best guess · edit: store the teacher's mark · reject: student must retake
 * Every decision is written to the audit log.
 */
export async function reviewSheet(input: z.input<typeof Review>): Promise<ReviewResult> {
  const parsed = Review.safeParse(input);
  if (!parsed.success) return { ok: false, error: "Invalid review" };
  const { sheetId, action, mark, note } = parsed.data;
  let ctx: Awaited<ReturnType<typeof teacherSheet>>;
  try {
    ctx = await teacherSheet(sheetId);
  } catch (e) {
    if (e instanceof AuthzError) return { ok: false, error: e.status === 404 ? "Sheet not found" : e.message };
    throw e;
  }
  const { teacher, sheet } = ctx;
  if (sheet.status !== "NEEDS_REVIEW") return { ok: false, error: "Already decided" };
  const max = sheet.entry.session.subject.maxMark;
  const field = sheet.kind === "RECORD" ? "recordMark" : "testMark";

  if (action === "reject") {
    await db.sheet.update({
      where: { id: sheetId },
      data: {
        status: "REJECTED",
        reason: note || "Your teacher asked you to retake this photo.",
        decidedBy: teacher.id,
        decidedAt: new Date(),
      },
    });
    revalidatePath("/teacher", "layout");
    return { ok: true };
  }

  const value = action === "edit" ? mark : (sheet.readMark ?? undefined);
  if (value == null || !Number.isInteger(value) || value < 0 || value > max)
    return { ok: false, error: `Enter a whole mark from 0 to ${max}.` };

  await db.$transaction([
    db.sheet.update({
      where: { id: sheetId },
      data: { status: "ACCEPTED", readMark: value, decidedBy: teacher.id, decidedAt: new Date() },
    }),
    db.labEntry.update({ where: { id: sheet.entryId }, data: { [field]: value } }),
    db.markEdit.create({
      data: {
        entryId: sheet.entryId,
        teacherId: teacher.id,
        field: `${field} (review: ${action === "edit" ? `edited from ${sheet.readMark ?? "unread"}` : "accepted reader"})`,
        oldValue: sheet.entry[field],
        newValue: value,
      },
    }),
  ]);
  revalidatePath("/teacher", "layout");
  return { ok: true };
}

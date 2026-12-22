"use server";
import { randomBytes } from "node:crypto";
import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { z } from "zod";
// Every action below starts with an authz helper (src/lib/authz.ts): it checks who
// is signed in BEFORE any query about the request, then checks ownership.
import { audit } from "@/lib/audit";
import { AuthzError, currentUser, teacherLab, teacherLabStudent, teacherSheet, teacherSubjectBatch } from "@/lib/authz";
import { db } from "@/lib/db";
import { MARK_FIELDS } from "@/lib/marks";
import { clientIp } from "@/lib/request";
import { safeLocalPath } from "@/lib/safe-redirect";
import { CodeMarkText, formFields, Id, OptionalMark } from "@/lib/validation";

const LOCKED = "This lab's marks are locked. Ask an admin to unlock it.";

/** Optional "why" a teacher types next to a change. Plain text, short. */
const Reason = z.string().trim().max(200).optional();

const StartLab = z.object({
  subjectId: Id,
  batchId: Id,
  labNumber: z.coerce.number().int().min(1).max(30),
});

/** Opens (or re-opens) the session for one lab of one batch, then shows the QR screen. */
export async function startLab(formData: FormData) {
  const { subjectId, batchId, labNumber } = StartLab.parse(formFields(formData, ["subjectId", "batchId", "labNumber"]));
  const { session: me, teacher, subject } = await teacherSubjectBatch(subjectId, batchId);
  if (labNumber > subject.labCount) throw new Error("Lab number out of range");
  const existing = await db.labSession.findUnique({
    where: { subjectId_batchId_labNumber: { subjectId, batchId, labNumber } },
    select: { lockedAt: true },
  });
  if (existing?.lockedAt) throw new Error(LOCKED);

  const id = await db.$transaction(async (tx) => {
    // One live lab per batch at a time.
    await tx.labSession.updateMany({
      where: { batchId, status: "OPEN", NOT: { labNumber, subjectId } },
      data: { status: "CLOSED", closedAt: new Date() },
    });
    const secret = randomBytes(32).toString("hex");
    const lab = await tx.labSession.upsert({
      where: { subjectId_batchId_labNumber: { subjectId, batchId, labNumber } },
      create: { subjectId, batchId, labNumber, teacherId: teacher.id, secret },
      update: { status: "OPEN", closedAt: null, lastHeartbeat: new Date(), secret },
    });
    await audit({ actorUserId: me.userId, action: "LAB_OPEN", targetType: "LabSession", targetId: lab.id }, tx);
    return lab.id;
  });
  redirect(`/teacher/session/${id}`);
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
  // optional: a form without the field (older page, API caller) leaves the code mark alone instead of wiping it
  codeMark: z
    .union([z.literal(""), CodeMarkText])
    .transform((v) => (v === "" ? null : v))
    .optional(),
  reason: Reason,
});

export type EntryState = { ok?: boolean; error?: string } | undefined;

/** Teacher override of a student's lab entry, written to the audit log. */
export async function updateEntry(_prev: EntryState, formData: FormData): Promise<EntryState> {
  const parsed = UpdateEntry.safeParse(
    formFields(formData, [
      "sessionId",
      "studentId",
      "present",
      "recordMark",
      "testMark",
      "portalMark1",
      "portalMark2",
      "codeMark",
      "reason",
    ]),
  );
  if (!parsed.success) return { error: "Marks must be whole numbers (the code mark may have one decimal, like 3.5)." };
  const { sessionId, studentId, present, reason, ...marks } = parsed.data;
  let ctx: Awaited<ReturnType<typeof teacherLabStudent>>;
  try {
    ctx = await teacherLabStudent(sessionId, studentId);
  } catch (e) {
    if (e instanceof AuthzError) return { error: e.message };
    throw e;
  }
  const { teacher, lab: session } = ctx;
  // Friendly message here; the database trigger (prisma/sql/audit.sql) would refuse it anyway.
  if (session.lockedAt) return { error: LOCKED };

  for (const f of MARK_FIELDS) {
    const v = marks[f];
    if (v != null && v > session.subject.maxMark) return { error: `Marks are out of ${session.subject.maxMark}.` };
  }

  const isPresent = present === "on";
  const ip = await clientIp();
  const existing = await db.labEntry.findUnique({ where: { sessionId_studentId: { sessionId, studentId } } });
  const codeChanged = marks.codeMark !== undefined && (existing?.codeMark ?? null) !== marks.codeMark;
  // The code mark comes from the rubric; changing it by hand must say why (it's what the student will ask about).
  if (codeChanged && !reason) return { error: "Give a reason for changing the C program mark." };
  // A hand-set code mark is kept even if the student submits again; clearing it hands it back to the rubric.
  const codeFlag = codeChanged ? { codeMarkByTeacher: marks.codeMark != null } : {};
  // One transaction: the mark change and its audit entries are saved together or not at all,
  // so a mark can never change without a record of who changed it.
  await db.$transaction(async (tx) => {
    const before = await tx.labEntry.findUnique({ where: { sessionId_studentId: { sessionId, studentId } } });
    const entry = await tx.labEntry.upsert({
      where: { sessionId_studentId: { sessionId, studentId } },
      create: { sessionId, studentId, present: isPresent, ...marks, ...codeFlag },
      update: { present: isPresent, ...marks, ...codeFlag },
    });

    // who (teacherId) · when (createdAt) · from where (ip) · why (reason)
    const who = { entryId: entry.id, teacherId: teacher.id, reason: reason || null, ip };
    const edits: (typeof who & { field: string; oldValue: number | null; newValue: number | null })[] = MARK_FIELDS.filter(
      (f) => marks[f] !== undefined && (before?.[f] ?? null) !== marks[f], // undefined = field not sent: unchanged
    ).map((f) => ({ ...who, field: f, oldValue: before?.[f] ?? null, newValue: marks[f] ?? null }));
    if ((before?.present ?? false) !== isPresent)
      edits.push({
        ...who,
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
  const { session: me } = await teacherLab(id);
  await db.$transaction(async (tx) => {
    await tx.labSession.update({ where: { id }, data: { status: "CLOSED", closedAt: new Date() } });
    await audit({ actorUserId: me.userId, action: "LAB_END", targetType: "LabSession", targetId: id }, tx);
  });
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
  if (sheet.entry.session.lockedAt) return { ok: false, error: LOCKED };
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
        reason: note || `review: ${action}`,
        ip: await clientIp(),
      },
    }),
  ]);
  revalidatePath("/teacher", "layout");
  return { ok: true };
}

/* ───────────────────────────── mark locking ───────────────────────────── */

export type LockState = { ok?: boolean; error?: string } | undefined;

/**
 * Lock a finished lab: from now on no mark or attendance in it can change, by
 * anyone, until an admin unlocks it. Use it once marks are final (e.g. sent to
 * the college portal). The database enforces it too (labentry_locked trigger).
 */
export async function lockLab(_prev: LockState, formData: FormData): Promise<LockState> {
  const id = Id.safeParse(formData.get("sessionId"));
  if (!id.success) return { error: "Bad lab" };
  let ctx: Awaited<ReturnType<typeof teacherLab>>;
  try {
    ctx = await teacherLab(id.data);
  } catch (e) {
    if (e instanceof AuthzError) return { error: e.message };
    throw e;
  }
  if (ctx.lab.status !== "CLOSED") return { error: "End the lab before locking its marks." };
  if (ctx.lab.lockedAt) return { ok: true };
  await db.$transaction(async (tx) => {
    await tx.labSession.update({ where: { id: id.data }, data: { lockedAt: new Date(), lockedById: ctx.teacher.id } });
    await audit({ actorUserId: ctx.session.userId, action: "LAB_LOCK", targetType: "LabSession", targetId: id.data }, tx);
  });
  revalidatePath("/teacher", "layout");
  return { ok: true };
}

const Unlock = z.object({
  sessionId: Id,
  reason: z.string().trim().min(5, "Say why (at least 5 characters)").max(200),
});

/** Admin only, with a reason. The reason and who/when/IP go to the append-only AuditEvent log. */
export async function unlockLab(_prev: LockState, formData: FormData): Promise<LockState> {
  const parsed = Unlock.safeParse(formFields(formData, ["sessionId", "reason"]));
  if (!parsed.success) return { error: parsed.error.issues[0]?.message ?? "Invalid" };
  const { sessionId, reason } = parsed.data;
  let user: Awaited<ReturnType<typeof currentUser>>;
  try {
    user = await currentUser();
    if (user.role !== "ADMIN") return { error: "Only an admin can unlock marks." };
  } catch (e) {
    if (e instanceof AuthzError) return { error: e.message };
    throw e;
  }
  if (!(await db.labSession.findUnique({ where: { id: sessionId }, select: { id: true } }))) return { error: "Not found" };
  await db.$transaction(async (tx) => {
    await tx.labSession.update({ where: { id: sessionId }, data: { lockedAt: null, lockedById: null } });
    await audit({ actorUserId: user.userId, action: "LAB_UNLOCK", targetType: "LabSession", targetId: sessionId, reason }, tx);
  });
  revalidatePath("/teacher", "layout");
  return { ok: true };
}

/* ───────────── the C program mark: teacher adjustment ───────────── */

const AdjustCode = z
  .object({
    sessionId: Id,
    studentId: Id,
    /** "" = hand it back to the rubric (best Submit counts again) */
    mark: z.union([z.literal(""), CodeMarkText]),
    reason: z.string().trim().min(3, "Say why you're changing it").max(200),
  })
  .strict();

/**
 * After reviewing a student's submits, a teacher sets the code mark by hand (with a
 * reason, in the audit log), or hands it back to the rubric. A hand-set mark isn't
 * replaced by later Submits (LabEntry.codeMarkByTeacher).
 */
export async function adjustCodeMark(raw: unknown): Promise<{ ok: true } | { ok: false; error: string }> {
  const parsed = AdjustCode.safeParse(raw);
  if (!parsed.success) return { ok: false, error: parsed.error.issues[0]?.message ?? "Use a number like 4 or 3.5." };
  const { sessionId, studentId, mark, reason } = parsed.data;
  let ctx: Awaited<ReturnType<typeof teacherLabStudent>>;
  try {
    ctx = await teacherLabStudent(sessionId, studentId);
  } catch (e) {
    if (e instanceof AuthzError) return { ok: false, error: e.message };
    throw e;
  }
  const { teacher, lab } = ctx;
  if (lab.lockedAt) return { ok: false, error: LOCKED };
  const max = lab.subject.maxMark;
  if (mark !== "" && mark > max) return { ok: false, error: `Marks are out of ${max}.` };

  const entry = await db.labEntry.findUnique({ where: { sessionId_studentId: { sessionId, studentId } } });
  if (!entry) return { ok: false, error: "This student has no entry for this lab." };

  let value: number | null;
  if (mark === "") {
    const best = await db.codeSubmission.aggregate({ where: { entryId: entry.id }, _max: { score: true } });
    value = best._max.score ?? null;
  } else value = mark;

  const ip = await clientIp();
  await db.$transaction([
    db.labEntry.update({ where: { id: entry.id }, data: { codeMark: value, codeMarkByTeacher: mark !== "" } }),
    db.markEdit.create({
      data: {
        entryId: entry.id,
        teacherId: teacher.id,
        field: mark === "" ? "codeMark (back to rubric)" : "codeMark (teacher review)",
        oldValue: entry.codeMark,
        newValue: value,
        reason,
        ip,
      },
    }),
  ]);
  revalidatePath("/teacher", "layout");
  return { ok: true };
}

import "server-only";
/**
 * Authorization: the ONE place that decides who may touch what.
 *
 * Every API route and server action gets its data through these helpers, never
 * by looking up an id the browser sent and trusting it. Each helper:
 *   1. checks who is signed in (on the server, from the session cookie)
 *   2. loads the record the request is about
 *   3. checks this user may touch THAT record (ownership, not just role)
 * and throws an AuthzError otherwise, so forgetting a check means no data.
 *
 * Pages use the redirecting helpers in session.ts / teacher.ts instead (a page
 * should send you to the login screen; an API should answer 401/403).
 *
 * The rules:
 *   - STUDENT: only their own student row, entries, sheets and notes.
 *   - TEACHER: only subjects they are assigned to, and only batches in the year
 *     that takes that subject. Any teacher of a subject may run its labs.
 *   - ADMIN:   every subject (still needs a teacher profile to change marks,
 *     because every change is signed by a teacher in the audit log).
 */
import { NextResponse } from "next/server";
import { asStudent, db } from "./db";
import { getSession, type Session } from "./session";

export class AuthzError extends Error {
  constructor(
    readonly status: 401 | 403 | 404,
    message: string,
  ) {
    super(message);
    this.name = "AuthzError";
  }
}
const unauthenticated = () => new AuthzError(401, "Sign in first");
const forbidden = (why = "Not allowed") => new AuthzError(403, why);
// For records the user may not see we answer 404, not 403: a 403 would confirm the id exists.
const notFound = () => new AuthzError(404, "Not found");

/** Turn an AuthzError into a JSON response for API routes. Anything else is a real bug: rethrow. */
export function authzResponse(e: unknown) {
  if (e instanceof AuthzError) return NextResponse.json({ error: e.message }, { status: e.status });
  throw e;
}

export async function currentUser(): Promise<Session> {
  const s = await getSession();
  if (!s) throw unauthenticated();
  return s;
}

/* ───────────────────────────── students ───────────────────────────── */

export async function currentStudent() {
  const session = await currentUser();
  if (session.role !== "STUDENT") throw forbidden();
  // student role: RLS returns only their own row
  const student = await asStudent(session.userId, (tx) => tx.student.findUnique({ where: { userId: session.userId } }));
  if (!student) throw forbidden("No student profile");
  return { session, student };
}

/* ───────────────────────────── teachers ───────────────────────────── */

export async function currentTeacher() {
  const session = await currentUser();
  if (session.role !== "TEACHER" && session.role !== "ADMIN") throw forbidden();
  const teacher = await db.teacher.findUnique({ where: { userId: session.userId }, include: { subjects: true } });
  if (!teacher) throw forbidden("No teacher profile");
  const subjectIds = new Set(teacher.subjects.map((s) => s.subjectId));
  const teaches = (subjectId: string) => session.role === "ADMIN" || subjectIds.has(subjectId);
  return { session, teacher, teaches };
}

/** A subject this teacher is assigned to. */
export async function teacherSubject(subjectId: string) {
  const ctx = await currentTeacher();
  if (!ctx.teaches(subjectId)) throw forbidden("Not your subject");
  const subject = await db.subject.findUnique({ where: { id: subjectId } });
  if (!subject) throw notFound();
  return { ...ctx, subject };
}

/** A subject + batch pair this teacher may work with: the batch must be the subject's year. */
export async function teacherSubjectBatch(subjectId: string, batchId: string) {
  const ctx = await teacherSubject(subjectId);
  const batch = await db.batch.findUnique({ where: { id: batchId }, include: { section: true } });
  // Batches aren't secret per teacher, so naming the problem leaks nothing.
  if (!batch || batch.section.year !== ctx.subject.year) throw new AuthzError(404, "That batch doesn't take this subject");
  return { ...ctx, batch };
}

/** A lab session of one of this teacher's subjects. */
export async function teacherLab(sessionId: string) {
  const ctx = await currentTeacher();
  const lab = await db.labSession.findUnique({
    where: { id: sessionId },
    include: { subject: true, batch: { include: { section: true } } },
  });
  if (!lab || !ctx.teaches(lab.subjectId)) throw notFound();
  return { ...ctx, lab };
}

/** A student who belongs to the batch this lab was held for. */
export async function teacherLabStudent(sessionId: string, studentId: string) {
  const ctx = await teacherLab(sessionId);
  const student = await db.student.findUnique({ where: { id: studentId } });
  if (!student || student.batchId !== ctx.lab.batchId) throw forbidden("That student isn't in this lab's batch.");
  return { ...ctx, student };
}

/** A photographed sheet from one of this teacher's subjects. */
export async function teacherSheet(sheetId: string) {
  const ctx = await currentTeacher();
  const sheet = await db.sheet.findUnique({
    where: { id: sheetId },
    include: { entry: { include: { session: { include: { subject: true } } } } },
  });
  if (!sheet || !ctx.teaches(sheet.entry.session.subjectId)) throw notFound();
  return { ...ctx, sheet };
}

/* ───────────────────────────── either role ───────────────────────────── */

/** A sheet photo: the student who took it, or a teacher of that subject. */
export async function viewableSheet(sheetId: string) {
  const session = await currentUser();
  if (session.role === "STUDENT") {
    // Two locks: RLS (the student role can't even see a classmate's sheet) and this ownership check.
    const sheet = await asStudent(session.userId, (tx) =>
      tx.sheet.findUnique({ where: { id: sheetId }, include: { entry: { include: { student: true } } } }),
    );
    if (!sheet || sheet.entry.student.userId !== session.userId) throw notFound();
    return sheet;
  }
  return (await teacherSheet(sheetId)).sheet;
}

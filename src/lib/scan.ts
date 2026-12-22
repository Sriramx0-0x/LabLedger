import "server-only";
import { AuthzError, currentStudent } from "./authz";
import { asStudent, db } from "./db";
import { verifyToken } from "./qr-token";
import { hit, RULES } from "./rate-limit";

/**
 * The signed-in student plus their entry for a lab session (if they've scanned in).
 * Read as the STUDENT database role: row-level security only lets them see labs of
 * their own batch and their own entry/sheets.
 */
export async function studentForSession(sessionId: string) {
  let me: Awaited<ReturnType<typeof currentStudent>>;
  try {
    me = await currentStudent();
  } catch (e) {
    if (e instanceof AuthzError) return { error: "auth" as const };
    throw e;
  }
  const { session: auth, student } = me;
  const { lab, entry } = await asStudent(auth.userId, async (tx) => ({
    lab: await tx.labSession.findUnique({
      where: { id: sessionId },
      include: { subject: true, batch: { include: { section: true } } },
    }),
    entry: await tx.labEntry.findUnique({
      where: { sessionId_studentId: { sessionId, studentId: student.id } },
      include: { sheets: { orderBy: { createdAt: "desc" } } },
    }),
  }));
  if (!lab) {
    // RLS hides other batches' labs. Only to show a helpful message: which batch is it for?
    // (via the app role: just the batch label, nothing about the lab's marks or any student)
    const other = await db.labSession.findUnique({
      where: { id: sessionId },
      select: { batch: { select: { number: true, section: { select: { stream: true, name: true } } } } },
    });
    return other ? { error: "batch" as const, lab: other } : { error: "missing" as const };
  }
  return { auth, student, lab, entry };
}

export type CheckIn = "ok" | "expired" | "invalid" | "limited" | "removed";

/**
 * Check a student in with the code they scanned.
 *   ok       checked in
 *   expired  an old-but-real code: honest bad luck (slow sign-in, the code flipped mid-scan), not counted
 *   invalid  not this lab's code. Counted per student: guessing the 96-bit code is already hopeless,
 *            and this stops a script hammering the page (limited = too many of these)
 *   removed  the teacher marked them absent, and only the teacher can undo that
 *
 * The QR secret is read here and nowhere else in a student's request; the student database login has
 * no right to it. That login can add its own entry but never change `present` on one (rls.sql).
 */
export async function checkIn(
  { auth, student, lab, entry }: Extract<Awaited<ReturnType<typeof studentForSession>>, { auth: unknown }>,
  token: string | undefined,
): Promise<CheckIn> {
  if (entry) return entry.present ? "ok" : "removed";
  const { secret } = await db.labSession.findUniqueOrThrow({ where: { id: lab.id }, select: { secret: true } });
  const check = token ? verifyToken(secret, token) : "invalid";
  if (check === "invalid" && !hit(`qr-bad:${student.id}`, RULES.qrBadToken).ok) return "limited";
  if (check === "ok")
    await asStudent(auth.userId, (tx) =>
      tx.labEntry.createMany({ data: { sessionId: lab.id, studentId: student.id, scannedAt: new Date() }, skipDuplicates: true }),
    );
  return check;
}

import "server-only";
import { asStudent, db } from "./db";
import { getSession } from "./session";

/**
 * The signed-in student plus their entry for a lab session (if they've scanned in).
 * Read as the STUDENT database role: row-level security only lets them see labs of
 * their own batch and their own entry/sheets.
 */
export async function studentForSession(sessionId: string) {
  const auth = await getSession();
  if (!auth || auth.role !== "STUDENT") return { error: "auth" as const };
  const found = await asStudent(auth.userId, async (tx) => {
    const student = await tx.student.findUnique({ where: { userId: auth.userId } });
    if (!student) return null;
    const lab = await tx.labSession.findUnique({
      where: { id: sessionId },
      include: { subject: true, batch: { include: { section: true } } },
    });
    const entry = lab
      ? await tx.labEntry.findUnique({
          where: { sessionId_studentId: { sessionId, studentId: student.id } },
          include: { sheets: { orderBy: { createdAt: "desc" } } },
        })
      : null;
    return { student, lab, entry };
  });
  if (!found) return { error: "auth" as const };
  const { student, lab, entry } = found;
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

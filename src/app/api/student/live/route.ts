import { NextResponse } from "next/server";
import { authzResponse, currentStudent } from "@/lib/authz";
import { asStudent } from "@/lib/db";
import { isLive } from "@/lib/qr-token";

/**
 * Is a lab open for the signed-in student's batch right now? The student page
 * polls this (only while lab reminders are switched on) to notify them when
 * their lab opens. Returns nothing about other students.
 */
export async function GET() {
  let ctx: Awaited<ReturnType<typeof currentStudent>>;
  try {
    ctx = await currentStudent();
  } catch (e) {
    return authzResponse(e);
  }
  const { session, student } = ctx;
  const open = await asStudent(session.userId, (tx) =>
    tx.labSession.findMany({
      where: { batchId: student.batchId, status: "OPEN" },
      select: { id: true, labNumber: true, status: true, lastHeartbeat: true, subject: { select: { name: true } } },
    }),
  );
  const lab = open.find(isLive);
  return NextResponse.json(
    { lab: lab ? { sessionId: lab.id, labNumber: lab.labNumber, subject: lab.subject.name } : null },
    { headers: { "Cache-Control": "no-store" } },
  );
}

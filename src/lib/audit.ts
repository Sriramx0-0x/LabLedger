import "server-only";
import { db } from "./db";
import { clientIp } from "./request";

type Action = "LOGIN_OK" | "LOGIN_FAIL" | "LAB_OPEN" | "LAB_END" | "LAB_LOCK" | "LAB_UNLOCK" | "EXPORT" | "PROBLEM_SAVE" | "PROBLEM_IMPORT";

/**
 * Write a security event: who did what, to which record, from where. The table is append-only, so
 * history can't be rewritten. Check-ins, automatic marks and password changes are logged by the
 * database itself (prisma/sql/audit.sql), so no code path can skip them.
 *
 * Pass the transaction when the event belongs to a change: both are saved, or neither.
 * Never put anything a person typed into a sign-in form in here.
 */
export async function audit(
  e: { actorUserId: string; action: Action; targetType: string; targetId: string; reason?: string },
  tx: Pick<typeof db, "auditEvent"> = db,
) {
  await tx.auditEvent.create({ data: { ...e, ip: await clientIp() } });
}

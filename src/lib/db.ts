import "server-only";
import { PrismaClient } from "@prisma/client";
import { clientIp } from "./request";

/**
 * Two database logins (see prisma/sql/rls.sql):
 *
 *   db           labledger_app: teacher pages, teacher actions, system work. Least
 *                privilege (no DDL, no trigger changes, audit tables insert-only).
 *                Who-may-see-what for teachers is decided in src/lib/authz.ts.
 *
 *   asStudent()  labledger_student: EVERY query made for a student request. Postgres
 *                row-level security shows only that student's own rows, so even a
 *                query that forgot "where studentId = me" can't leak a classmate's
 *                marks. If the user id isn't set, the student role sees nothing.
 */
/** Never fetched unless a query asks for them by name, so an `include` can't carry them into a page. */
const omit = { user: { passwordHash: true }, labSession: { secret: true } } as const;

const client = (url: "DATABASE_URL" | "DATABASE_STUDENT_URL") => {
  if (!process.env[url]) throw new Error(`${url} is not set (see .env.example)`);
  return new PrismaClient({ datasourceUrl: process.env[url], omit });
};
type Client = ReturnType<typeof client>;
const g = globalThis as unknown as { prisma?: Client; prismaStudent?: Client };

export const db = g.prisma ?? client("DATABASE_URL");
const studentClient = g.prismaStudent ?? client("DATABASE_STUDENT_URL");

if (process.env.NODE_ENV !== "production") {
  g.prisma = db;
  g.prismaStudent = studentClient;
}

export type Tx = Parameters<Parameters<Client["$transaction"]>[0]>[0];

/** Tell the database who is acting and from where, for this transaction only (its triggers log it). */
export const setActor = async (tx: Tx, userId: string) =>
  tx.$executeRaw`SELECT set_config('app.user_id', ${userId}, true), set_config('app.ip', ${(await clientIp()) ?? ""}, true)`;

/**
 * Run `fn` as the student `userId`: one transaction whose first statement sets
 * app.user_id (SET LOCAL semantics: it ends with the transaction, so a pooled
 * connection can never carry one student's id into another student's request).
 *
 * Keep it short: no slow network calls (the OCR reader) inside.
 */
export function asStudent<T>(userId: string, fn: (tx: Tx) => Promise<T>): Promise<T> {
  return studentClient.$transaction(async (tx) => {
    await setActor(tx, userId);
    return fn(tx);
  });
}

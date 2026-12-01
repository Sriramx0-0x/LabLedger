import "server-only";
import { type Prisma, PrismaClient } from "@prisma/client";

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
const g = globalThis as unknown as { prisma?: PrismaClient; prismaStudent?: PrismaClient };

export const db = g.prisma ?? new PrismaClient();

const studentClient =
  g.prismaStudent ??
  new PrismaClient({
    datasourceUrl:
      process.env.DATABASE_STUDENT_URL ??
      (() => {
        throw new Error("DATABASE_STUDENT_URL is not set (see .env.example)");
      })(),
  });

if (process.env.NODE_ENV !== "production") {
  g.prisma = db;
  g.prismaStudent = studentClient;
}

export type StudentTx = Prisma.TransactionClient;

/**
 * Run `fn` as the student `userId`: one transaction whose first statement sets
 * app.user_id (SET LOCAL semantics: it ends with the transaction, so a pooled
 * connection can never carry one student's id into another student's request).
 *
 * Keep it short: no slow network calls (the OCR reader) inside.
 */
export function asStudent<T>(userId: string, fn: (tx: StudentTx) => Promise<T>): Promise<T> {
  return studentClient.$transaction(async (tx) => {
    await tx.$executeRaw`SELECT set_config('app.user_id', ${userId}, true)`;
    return fn(tx);
  });
}

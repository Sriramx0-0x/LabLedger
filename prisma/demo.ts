/**
 * What counts as demo data, and two checks built on it:
 *   refuseToWipe()  the seed deletes everything first, so it runs only on a database that is empty or all demo
 *   demoLeftovers() what must be gone before real use (pnpm golive:check)
 */
import type { PrismaClient } from "@prisma/client";
import bcrypt from "bcryptjs";

type Db = Pick<PrismaClient, "user" | "$queryRaw">;

export const DEMO = {
  teacher: { loginId: "teacher@labledger.dev", password: "teacher123" },
  student: { loginId: "1LL26CS001", password: "student123" },
};
const SUBJECTS = ["BCS103", "BCS304"];
/** Demo and test people: staff at labledger.dev, students with the made-up college code 1LL. Nobody real matches. */
const DEMO_ID = "(@labledger\\.dev|^1LL[0-9]{2}(CS|CI)[0-9]{3})$";

/** Throws unless wiping this database loses nothing but demo data. `--wipe-database=<host>/<name>` overrides that, never in production. */
export async function refuseToWipe(db: Db, url: string, args = process.argv, env = process.env.NODE_ENV) {
  if (env === "production") throw new Error("Refused: the demo seed deletes everything, and NODE_ENV is production.");
  const [tables] = await db.$queryRaw<{ found: boolean }[]>`SELECT to_regclass('"User"') IS NOT NULL AS found`;
  if (!tables?.found) return; // brand-new database
  const [real] = await db.$queryRaw<{ users: number; students: number; subjects: number }[]>`SELECT
    (SELECT count(*)::int FROM "User" WHERE "loginId" !~ ${DEMO_ID}) AS users,
    (SELECT count(*)::int FROM "Student" WHERE usn !~ ${DEMO_ID}) AS students,
    (SELECT count(*)::int FROM "Subject" WHERE code <> ALL(${SUBJECTS})) AS subjects`;
  const found = Object.entries(real ?? { unknown: 1 }).filter(([, n]) => n > 0);
  const { host, pathname } = new URL(url);
  if (!found.length || args.includes(`--wipe-database=${host}${pathname}`)) return;
  throw new Error(
    `Refused: ${host}${pathname} holds data the demo seed didn't create (${found.map(([k, n]) => `${n} ${k}`).join(", ")}). ` +
      `Seeding deletes everything in it, marks and audit log included. If you mean that: pnpm db:seed -- --wipe-database=${host}${pathname}`,
  );
}

/** Demo accounts that still exist, and ANY account that still opens with a demo password. Empty = none. */
export async function demoLeftovers(db: Db): Promise<string[]> {
  const users = await db.user.findMany({ select: { loginId: true, passwordHash: true } });
  const students = await db.$queryRaw<{ usn: string }[]>`SELECT usn FROM "Student" WHERE usn ~ ${DEMO_ID}`;
  const out = students.length ? [`${students.length} demo students are still in the class lists`] : [];
  for (const { loginId, passwordHash } of users) {
    if (new RegExp(DEMO_ID).test(loginId)) out.push(`${loginId}: demo account still exists`);
    for (const { password } of Object.values(DEMO))
      if (await bcrypt.compare(password, passwordHash)) out.push(`${loginId}: signs in with a demo password`);
  }
  return out;
}

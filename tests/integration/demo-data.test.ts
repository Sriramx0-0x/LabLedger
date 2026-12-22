/** The demo seed can't wipe a database with real people in it, and pnpm golive:check notices leftover demo logins. */
import { spawnSync } from "node:child_process";
import { PrismaClient } from "@prisma/client";
import { afterAll, describe, expect, it } from "vitest";
import { DEMO, demoLeftovers, refuseToWipe } from "../../prisma/demo";

const url = process.env.DATABASE_OWNER_URL ?? "";
const { host, pathname } = new URL(url);
const owner = new PrismaClient({ datasourceUrl: url });
afterAll(() => owner.$disconnect());

const pnpm = (args: string[], env = {}) => {
  const r = spawnSync("pnpm", ["-s", ...args], { encoding: "utf8", env: { ...process.env, ...env } });
  return { ok: r.status === 0, said: r.stdout + r.stderr };
};
/** Try something in the real database, then undo it. */
const undo = async <T>(fn: (tx: Parameters<Parameters<typeof owner.$transaction>[0]>[0]) => Promise<T>) => {
  let out: T | undefined;
  await owner
    .$transaction(
      async (tx) => {
        out = await fn(tx);
        throw new Error("UNDO");
      },
      { timeout: 20_000 },
    )
    .catch((e: Error) => {
      if (e.message !== "UNDO") throw e;
    });
  return out as T;
};
const PERSON = { loginId: "real.person@college.example", name: "Real Person", role: "TEACHER", passwordHash: "x" } as const;

describe("the demo seed", { timeout: 60_000 }, () => {
  it("runs on demo data (positive control), whatever the flag says", async () => {
    await expect(refuseToWipe(owner, url, [], "test")).resolves.toBeUndefined();
  });

  it("refuses in production, even on demo data and even with the flag", async () => {
    await expect(refuseToWipe(owner, url, [`--wipe-database=${host}${pathname}`], "production")).rejects.toThrow(/production/);
  });

  it.each([
    [
      "one real login",
      "INSERT INTO \"User\" (id, \"loginId\", name, role, \"passwordHash\") VALUES ('r', 'real@college.example', 'R', 'TEACHER', 'x')",
    ],
    ["one real student", `UPDATE "Student" SET usn = '4XX26CS001' WHERE usn = '1LL26CS003'`],
    ["a real subject", `INSERT INTO "Subject" (id, code, name, year, "labCount") VALUES ('r', 'BCS999', 'Real Lab', 1, 10)`],
  ])("refuses a database with %s, unless the flag names that exact database", async (_, sql) => {
    await undo(async (tx) => {
      await tx.$executeRawUnsafe(sql);
      await expect(refuseToWipe(tx, url, [], "test")).rejects.toThrow(/didn't create/);
      await expect(refuseToWipe(tx, url, ["--wipe-database=other.example/labledger"], "test")).rejects.toThrow(/didn't create/);
      await expect(refuseToWipe(tx, url, [`--wipe-database=${host}${pathname}`], "test")).resolves.toBeUndefined();
    });
  });

  it("the real commands stop before deleting anything", async () => {
    const before = await owner.labEntry.count();
    expect(pnpm(["db:seed"], { NODE_ENV: "production" }).ok).toBe(false);
    await owner.user.create({ data: PERSON });
    try {
      const r = pnpm(["db:seed"]);
      expect(r).toMatchObject({ ok: false, said: expect.stringContaining("1 users") });
      expect(r.said).not.toContain(new URL(url).password);
      expect(pnpm(["exec", "tsx", "scripts/demo-data.ts", "guard"]).ok).toBe(false); // what db:reset runs first
      expect(await owner.labEntry.count()).toBe(before);
    } finally {
      await owner.user.delete({ where: { loginId: PERSON.loginId } });
    }
  });
});

describe("pnpm golive:check", { timeout: 60_000 }, () => {
  it("fails while the demo logins exist, and says their passwords still work", async () => {
    const r = pnpm(["golive:check"]);
    expect(r.ok).toBe(false);
    for (const { loginId } of Object.values(DEMO)) {
      expect(r.said).toContain(`${loginId}: demo account still exists`);
      expect(r.said).toContain(`${loginId}: signs in with a demo password`);
    }
  });

  it("isn't fooled by renaming the account; passes once nothing is left", async () => {
    await undo(async (tx) => {
      await tx.$executeRaw`UPDATE "Student" SET usn = 'REAL' || id`;
      await tx.$executeRaw`UPDATE "User" SET "loginId" = id || '@college.example'`;
      const teacher = await tx.user.findFirstOrThrow({ where: { teacher: { subjects: { some: {} } } } });
      expect(await demoLeftovers(tx)).toContain(`${teacher.loginId}: signs in with a demo password`);
      await tx.$executeRaw`UPDATE "User" SET "passwordHash" = 'x'`;
      expect(await demoLeftovers(tx)).toEqual([]);
    });
  });
});

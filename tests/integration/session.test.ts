/**
 * Session revocation, with the REAL session code (src/lib/session.ts) and the real
 * database. Only the cookie jar is faked: a Map standing in for the browser.
 */
import { PrismaClient } from "@prisma/client";
import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";

const jar = vi.hoisted(() => new Map<string, string>());
vi.mock("server-only", () => ({}));
vi.mock("react", async (orig) => ({ ...(await orig<typeof import("react")>()), cache: <T>(fn: T) => fn })); // no per-request cache in tests
vi.mock("next/headers", () => ({
  cookies: async () => ({
    get: (k: string) => (jar.has(k) ? { value: jar.get(k) } : undefined),
    set: (k: string, v: string) => jar.set(k, v),
    delete: (k: string) => jar.delete(k),
  }),
}));

const { createSession, destroySession, getSession, revokeSessions } = await import("@/lib/session");
const owner = new PrismaClient({ datasourceUrl: process.env.DATABASE_OWNER_URL });
let user = { id: "", role: "TEACHER" as const, name: "", sessionVersion: 0 };

beforeAll(async () => {
  const u = await owner.user.findUniqueOrThrow({ where: { loginId: "teacher@labledger.dev" } });
  user = { id: u.id, role: "TEACHER", name: u.name, sessionVersion: u.sessionVersion };
});
afterAll(async () => {
  await owner.$disconnect();
});

const signIn = async () => {
  const v = (await owner.user.findUniqueOrThrow({ where: { id: user.id } })).sessionVersion;
  await createSession({ userId: user.id, role: user.role, name: user.name }, v);
  return jar.get("ll_session") as string;
};

describe("session revocation", () => {
  it("positive control: a fresh sign-in works", async () => {
    jar.clear();
    await signIn();
    expect((await getSession())?.userId).toBe(user.id);
  });

  it("signing out kills a STOLEN copy of the cookie too, not just this browser's", async () => {
    jar.clear();
    const stolen = await signIn(); // attacker copies the cookie
    await destroySession(); // the real user signs out
    expect(jar.has("ll_session")).toBe(false);
    jar.set("ll_session", stolen); // attacker replays their copy
    expect(await getSession()).toBeNull();
  });

  it("revokeSessions() signs the user out on every device at once", async () => {
    jar.clear();
    const phone = await signIn();
    const labPc = await signIn();
    await revokeSessions(user.id);
    for (const c of [phone, labPc]) {
      jar.set("ll_session", c);
      expect(await getSession()).toBeNull();
    }
  });

  it("signing in again after revocation works (new cookie, new version)", async () => {
    jar.clear();
    await signIn();
    expect((await getSession())?.userId).toBe(user.id);
  });

  it("the app's DB login may bump sessionVersion but can't touch anything else on User", async () => {
    const { db } = await import("@/lib/db");
    await expect(db.user.update({ where: { id: user.id }, data: { role: "ADMIN" } })).rejects.toThrow(/permission denied/);
    await expect(db.user.update({ where: { id: user.id }, data: { passwordHash: "x" } })).rejects.toThrow(/permission denied/);
  });
});

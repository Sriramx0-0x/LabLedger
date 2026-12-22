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
  headers: async () => new Headers(),
  cookies: async () => ({
    get: (k: string) => (jar.has(k) ? { value: jar.get(k) } : undefined),
    set: (k: string, v: string) => jar.set(k, v),
    delete: (k: { name: string }) => jar.delete(k.name),
  }),
}));

const { createSession, destroySession, getSession, revokeSessions } = await import("@/lib/session");
const owner = new PrismaClient({ datasourceUrl: process.env.DATABASE_OWNER_URL });
const COOKIE = "__Host-ll_session";
let user = { id: "" };

beforeAll(async () => {
  user = await owner.user.findUniqueOrThrow({ where: { loginId: "teacher@labledger.dev" }, select: { id: true } });
});
afterAll(async () => {
  await owner.$disconnect();
});

const signIn = async () => {
  const v = (await owner.user.findUniqueOrThrow({ where: { id: user.id } })).sessionVersion;
  await createSession(user.id, v);
  return jar.get(COOKIE) as string;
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
    expect(jar.has(COOKIE)).toBe(false);
    jar.set(COOKIE, stolen); // attacker replays their copy
    expect(await getSession()).toBeNull();
  });

  it("revokeSessions() signs the user out on every device at once", async () => {
    jar.clear();
    const phone = await signIn();
    const labPc = await signIn();
    await revokeSessions(user.id);
    for (const c of [phone, labPc]) {
      jar.set(COOKIE, c);
      expect(await getSession()).toBeNull();
    }
  });

  it("signing in again after revocation works (new cookie, new version)", async () => {
    jar.clear();
    await signIn();
    expect((await getSession())?.userId).toBe(user.id);
  });

  it("the app's DB login can't change a role, or the password of anyone but the person whose request it is", async () => {
    const { db, setActor } = await import("@/lib/db");
    const set = (data: object, actor = "someone-else") =>
      db.$transaction(async (tx) => {
        await setActor(tx, actor);
        await tx.user.updateMany({ where: { id: user.id }, data });
      });
    await expect(set({ role: "ADMIN" }, user.id)).rejects.toThrow(/permission denied/);
    await expect(set({ passwordHash: "x" })).rejects.toThrow(/only change their own password/);
    await expect(db.user.updateMany({ data: { passwordHash: "x" } })).rejects.toThrow(/only change their own password/);
  });
});

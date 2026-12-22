/**
 * Attacks on accounts, check-in and marks. Each test tries something a bored student (or whoever
 * finds an unlocked laptop) would try, against the REAL sign-in, session, actions, routes and
 * database. Only the browser (a cookie jar) and the paid photo reader are faked.
 */
import { PrismaClient } from "@prisma/client";
import bcrypt from "bcryptjs";
import sharp from "sharp";
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";

const jar = vi.hoisted(() => new Map<string, string>());
const reader = vi.hoisted(() => ({ mark: 4, during: async () => {} }));
vi.mock("server-only", () => ({}));
vi.mock("next/cache", () => ({ revalidatePath: () => {} }));
vi.mock("react", async (orig) => ({ ...(await orig<typeof import("react")>()), cache: <T>(fn: T) => fn })); // no per-request cache in tests
vi.mock("next/headers", () => ({
  headers: async () => new Headers({ "x-real-ip": "203.0.113.7" }),
  cookies: async () => ({
    get: (k: string) => (jar.has(k) ? { name: k, value: jar.get(k) } : undefined),
    set: (k: string, v: string) => void jar.set(k, v),
    delete: (k: string | { name: string }) => void jar.delete(typeof k === "string" ? k : k.name),
  }),
}));
vi.mock("next/navigation", () => ({
  redirect: (to: string) => {
    throw new Error(`REDIRECT ${to}`);
  },
  notFound: () => {
    throw new Error("NOT_FOUND");
  },
}));
/** A reader that is always sure. `during` runs while the photo is "being read" (seconds in real life). */
vi.mock("@/lib/reader", () => ({
  readSheet: async () => {
    const { mark } = reader;
    await reader.during();
    return { outcome: "ACCEPT", mark, reasons: [], message: "", readings: [], failures: [] };
  },
}));

const { db } = await import("@/lib/db");
const owner = new PrismaClient({ datasourceUrl: process.env.DATABASE_OWNER_URL });
const studentRole = new PrismaClient({ datasourceUrl: process.env.DATABASE_STUDENT_URL });
const { login, changePassword } = await import("@/app/actions/auth");
const { updateEntry } = await import("@/app/actions/teacher");
const { getSession } = await import("@/lib/session");
const { studentForSession, checkIn } = await import("@/lib/scan");
const { tokenFor } = await import("@/lib/qr-token");
const rateLimit = await import("@/lib/rate-limit");
const sheetRoute = await import("@/app/api/scan/[id]/sheet/route");
const importRoute = await import("@/app/api/import/route");
const exportRoute = await import("@/app/api/export/route");
const { NextRequest } = await import("next/server");

const TEACHER = { role: "TEACHER", loginId: "teacher@labledger.dev", password: "teacher123" };
const STUDENT = { role: "STUDENT", loginId: "1LL26CS001", password: "student123" };
const MATE = { role: "STUDENT", loginId: "1LL26CS002", password: "a mate's own password" };
const SECRET = "attack-test-secret-0123456789";
let labId = ""; // BCS103 lab 10, OPEN, for the demo student's batch
let subjectId = "";
let batchId = "";
let teacherUser = "";
const user: Record<string, string> = {};
const student: Record<string, string> = {};

const form = (o: Record<string, string>) => {
  const f = new FormData();
  for (const [k, v] of Object.entries(o)) f.set(k, v);
  return f;
};
const signIn = async (who: typeof TEACHER) => {
  await expect(login(undefined, form(who))).rejects.toThrow("REDIRECT"); // success ends in a redirect
};
const entryOf = (who: typeof STUDENT) =>
  owner.labEntry.findUnique({ where: { sessionId_studentId: { sessionId: labId, studentId: student[who.loginId] ?? "" } } });
const events = (action: string, targetId = "") =>
  owner.auditEvent.findMany({ where: { action, targetId }, orderBy: { createdAt: "desc" } });
/** Run queries as the student database login, the way a bug or injection in a student page would. */
const asRole = <T>(userId: string, fn: (tx: Parameters<Parameters<typeof studentRole.$transaction>[0]>[0]) => Promise<T>) =>
  studentRole.$transaction(async (tx) => {
    await tx.$executeRaw`SELECT set_config('app.user_id', ${userId}, true)`;
    return fn(tx);
  });

beforeAll(async () => {
  const subject = await owner.subject.findUniqueOrThrow({ where: { code: "BCS103" } });
  subjectId = subject.id;
  const demo = await owner.student.findUniqueOrThrow({ where: { usn: STUDENT.loginId } });
  batchId = demo.batchId;
  const mate = await owner.student.findUniqueOrThrow({ where: { usn: MATE.loginId } });
  const passwordHash = await bcrypt.hash(MATE.password, 4);
  const mateUser = await owner.user.create({
    data: {
      loginId: MATE.loginId,
      name: mate.name,
      role: "STUDENT",
      passwordHash,
      mustChangePassword: false,
      student: { connect: { id: mate.id } },
    },
  });
  Object.assign(user, { [STUDENT.loginId]: demo.userId, [MATE.loginId]: mateUser.id });
  Object.assign(student, { [STUDENT.loginId]: demo.id, [MATE.loginId]: mate.id });
  const teacher = await owner.teacher.findFirstOrThrow({ where: { user: { loginId: TEACHER.loginId } } });
  teacherUser = teacher.userId;
  const lab = await owner.labSession.create({
    data: { subjectId, batchId, labNumber: 10, teacherId: teacher.id, status: "OPEN", secret: SECRET },
  });
  labId = lab.id;
});
beforeEach(() => {
  rateLimit.resetAll();
  jar.clear();
  reader.mark = 4;
  reader.during = async () => {};
});
afterAll(async () => {
  for (const c of [db, owner, studentRole]) await c.$disconnect();
});

describe("signing in", () => {
  it("30 guesses sent at the same moment get no more tries than 5 sent one by one", async () => {
    const r = await Promise.all(Array.from({ length: 30 }, (_, i) => login(undefined, form({ ...TEACHER, password: `guess${i}` }))));
    expect(r.filter((x) => x?.error === "That ID and password don't match.")).toHaveLength(5);
    expect(r.filter((x) => /Too many/.test(x?.error ?? ""))).toHaveLength(25);
  });

  it("an ID that doesn't exist does the same slow password check, so timing doesn't reveal real IDs", async () => {
    const compare = vi.spyOn(bcrypt, "compare");
    await login(undefined, form({ ...TEACHER, loginId: "nobody@labledger.dev" }));
    expect(compare).toHaveBeenCalledTimes(1);
    compare.mockRestore();
  });

  it("a prankster's wrong guesses can't lock the teacher out of their own laptop", async () => {
    await signIn(TEACHER); // the teacher has used this browser before
    const laptop = new Map(jar);
    jar.clear(); // the prankster's browser
    for (let i = 0; i < 6; i++) await login(undefined, form({ ...TEACHER, password: "x" }));
    expect((await login(undefined, form(TEACHER)))?.error).toMatch(/Too many/); // strangers are locked out...
    for (const [k, v] of laptop) jar.set(k, v);
    await signIn(TEACHER); // ...the teacher's own browser isn't
  });

  it("the browser marker is not a way in: it isn't accepted as a session", async () => {
    await signIn(STUDENT);
    const device = [...jar].find(([k]) => k.includes("device"))?.[1] ?? "";
    const sessionCookie = [...jar.keys()].find((k) => k.includes("session")) ?? "";
    expect(device).not.toBe("");
    jar.clear();
    jar.set(sessionCookie, device);
    expect(await getSession()).toBeNull();
  });

  it("good and bad sign-ins are recorded, but never what was typed (people type passwords into the wrong box)", async () => {
    const me = user[STUDENT.loginId] ?? "";
    await login(undefined, form({ ...STUDENT, password: "wrong" }));
    await login(undefined, form({ ...STUDENT, loginId: "MySecretPassword" }));
    await signIn(STUDENT);
    expect((await events("LOGIN_FAIL", me))[0]).toMatchObject({ actorUserId: me, ip: "203.0.113.7" });
    expect((await events("LOGIN_OK", me)).length).toBeGreaterThan(0);
    expect((await events("LOGIN_FAIL", "unknown")).length).toBeGreaterThan(0);
    expect(JSON.stringify(await owner.auditEvent.findMany()).toUpperCase()).not.toContain("MYSECRETPASSWORD");
  });
});

describe("changing a password", () => {
  const change = (current: string, password: string, confirm = password) => changePassword(undefined, form({ current, password, confirm }));
  const GOOD = "seven purple kettles";

  it("needs a signed-in person who knows the current password (an unlocked laptop isn't enough)", async () => {
    await expect(change("x", GOOD)).rejects.toThrow("REDIRECT /login");
    await signIn(MATE);
    for (let i = 0; i < 5; i++) expect(await change("not it", GOOD)).toMatchObject({ field: "current" });
    expect((await change(MATE.password, GOOD))?.error).toMatch(/Too many/);
  });

  it.each([
    ["too short", "short1"],
    ["the USN", "1LL26CS002!!"],
    ["their own name", "NAME"],
    ["the word password", "password2026"],
    ["only digits", "123456789012"],
    ["one character repeated", "aaaaaaaaaaaaaa"],
    ["longer than bcrypt reads", "x7!k".repeat(19)],
    ["the one they have now", MATE.password],
  ])("refuses %s", async (_, password) => {
    await signIn(MATE);
    const { name } = await owner.user.findUniqueOrThrow({ where: { loginId: MATE.loginId } });
    expect(await change(MATE.password, password === "NAME" ? `${name} 1234` : password)).toMatchObject({ field: "password" });
  });

  it("works, signs out every other device, keeps this one, and is logged", async () => {
    await signIn(MATE);
    const stolen = new Map(jar);
    await signIn(MATE);
    expect(await change(MATE.password, GOOD, "something else")).toMatchObject({ field: "confirm" });
    expect(await change(MATE.password, GOOD)).toEqual({ ok: true });
    MATE.password = GOOD;
    const me = user[MATE.loginId];
    expect((await getSession())?.userId).toBe(me);
    expect(await events("PASSWORD_CHANGE", me)).toMatchObject([{ actorUserId: me, ip: "203.0.113.7" }]);
    for (const [k, v] of stolen) jar.set(k, v);
    expect(await getSession()).toBeNull();
  });

  it("someone still on the password they were given can do nothing else until they replace it", async () => {
    await owner.user.update({ where: { loginId: MATE.loginId }, data: { mustChangePassword: true } });
    await expect(login(undefined, form({ ...MATE, next: "/scan/abc" }))).rejects.toThrow("REDIRECT /password?next=%2Fscan%2Fabc");
    expect(await getSession()).toBeNull(); // every page, action and API route sees "not signed in"
    expect(await studentForSession(labId)).toEqual({ error: "auth" });
    await expect(change(MATE.password, "nine orange teapots")).rejects.toThrow("REDIRECT /student");
    MATE.password = "nine orange teapots";
    expect((await getSession())?.userId).toBe(user[MATE.loginId]);
  });
});

describe("checking in", () => {
  const scan = async (who: typeof STUDENT, token: string) => {
    jar.clear();
    await signIn(who);
    const ctx = await studentForSession(labId);
    if (ctx.error) throw new Error(ctx.error);
    return checkIn(ctx, token);
  };

  it("needs the current code; a check-in is logged with who and from where", async () => {
    expect(await scan(STUDENT, "x".repeat(16))).toBe("invalid");
    expect(await scan(STUDENT, tokenFor(SECRET, Date.now() - 5 * 60_000).token)).toBe("expired");
    expect(await entryOf(STUDENT)).toBeNull();
    expect(await scan(STUDENT, tokenFor(SECRET).token)).toBe("ok");
    const e = await entryOf(STUDENT);
    expect(e?.present).toBe(true);
    expect(await events("CHECK_IN", e?.id)).toMatchObject([{ actorUserId: user[STUDENT.loginId], ip: "203.0.113.7" }]);
  });

  it("a student the teacher marked absent can't scan back in", async () => {
    expect(await scan(MATE, tokenFor(SECRET).token)).toBe("ok");
    jar.clear();
    await signIn(TEACHER);
    const blank = { recordMark: "", testMark: "", portalMark1: "", portalMark2: "" };
    const f = form({ sessionId: labId, studentId: student[MATE.loginId] ?? "", present: "off", ...blank });
    expect(await updateEntry(undefined, f)).toEqual({ ok: true });
    expect(await scan(MATE, tokenFor(SECRET).token)).toBe("removed");
    expect((await entryOf(MATE))?.present).toBe(false);
  });

  it("the student database login can't read the QR secret, so no student page can leak it", async () => {
    const me = user[STUDENT.loginId] ?? "";
    await expect(asRole(me, (tx) => tx.$queryRaw`SELECT secret FROM "LabSession"`)).rejects.toThrow(/permission denied/);
    await signIn(STUDENT);
    expect(JSON.stringify(await studentForSession(labId))).not.toContain(SECRET);
  });
});

describe("marks from photos", () => {
  const shot = (r: number) =>
    sharp({ create: { width: 64, height: 48, channels: 3, background: { r, g: 90, b: 160 } } })
      .jpeg()
      .toBuffer();
  const send = async (bytes: Buffer, kind: "RECORD" | "TEST") => {
    const f = form({ kind });
    f.set("image", new Blob([new Uint8Array(bytes)], { type: "image/jpeg" }));
    const req = new Request("https://localhost/x", { method: "POST", body: f });
    const res = await sheetRoute.POST(req, { params: Promise.resolve({ id: labId }) });
    return { http: res.status, ...((await res.json()) as { status?: string; error?: string }) };
  };
  beforeAll(async () => {
    await owner.labEntry.upsert({
      where: { sessionId_studentId: { sessionId: labId, studentId: student[STUDENT.loginId] ?? "" } },
      create: { sessionId: labId, studentId: student[STUDENT.loginId] ?? "" },
      update: {},
    });
  });
  beforeEach(async () => signIn(STUDENT));

  it("two photos sent at once: one mark is saved, the other goes to the teacher (no picking the better one)", async () => {
    reader.during = () => new Promise((r) => setTimeout(r, 300));
    const first = send(await shot(1), "RECORD");
    await new Promise((r) => setTimeout(r, 100));
    reader.mark = 5;
    const both = await Promise.all([first, send(await shot(2), "RECORD")]);
    expect(both.map((x) => x.status)).toEqual(["ACCEPTED", "NEEDS_REVIEW"]);
    const e = await entryOf(STUDENT);
    expect(e?.recordMark).toBe(4);
    expect(await events("MARK_AUTO", e?.id)).toMatchObject([{ reason: "recordMark: none to 4" }]);
  });

  it("the same photo with a byte added is still the same photo", async () => {
    expect(await send(Buffer.concat([await shot(1), Buffer.from([0])]), "TEST")).toMatchObject({
      http: 409,
      error: "This exact photo was already submitted. Take a new one.",
    });
  });

  it("a photo never overwrites a mark the teacher typed, even while it is being read", async () => {
    reader.during = async () => {
      await db.labEntry.updateMany({ where: { sessionId: labId, studentId: student[STUDENT.loginId] }, data: { testMark: 1 } });
    };
    expect((await send(await shot(20), "TEST")).status).toBe("NEEDS_REVIEW");
    expect((await entryOf(STUDENT))?.testMark).toBe(1);
  });

  it("the database holds the same line: the student login can't touch these, whatever the code does", async () => {
    const id = (await entryOf(STUDENT))?.id ?? "";
    const set = (data: object) => asRole(user[STUDENT.loginId] ?? "", (tx) => tx.labEntry.updateMany({ where: { id }, data }));
    await owner.labEntry.update({ where: { id }, data: { recordMark: 4, testMark: 1, codeMark: 2, codeMarkByTeacher: true } });
    await expect(set({ recordMark: 5 })).rejects.toThrow(/only be changed by a teacher/);
    await expect(set({ testMark: null })).rejects.toThrow(/only be changed by a teacher/);
    await expect(set({ codeMark: 5 })).rejects.toThrow(/only be changed by a teacher/);
    for (const data of [{ portalMark1: 5 }, { codeMarkByTeacher: false }, { present: true }])
      await expect(set(data)).rejects.toThrow(/permission denied/);
    const moved = asRole(user[STUDENT.loginId] ?? "", (tx) => tx.sheet.updateMany({ data: { imagePath: "uploads/someone-else.jpg" } }));
    await expect(moved).rejects.toThrow(/permission denied/);
  });
});

describe("CSV import and Excel export", () => {
  const post = (csv: string) => {
    const f = form({ subject: subjectId, batch: batchId });
    f.set("file", new File([csv], "marks.csv", { type: "text/csv" }));
    const headers = { "x-real-ip": "203.0.113.7" };
    return importRoute.POST(new Request("https://localhost/api/import", { method: "POST", body: f, headers }));
  };
  const lab2 = () =>
    owner.labEntry.findFirstOrThrow({ where: { student: { usn: STUDENT.loginId }, session: { subjectId, labNumber: 2 } } });
  beforeEach(async () => signIn(TEACHER));

  it("a blank cell changes nothing: a half-filled sheet can't wipe marks or attendance", async () => {
    const { recordMark, testMark, present } = await lab2();
    expect((await post(`USN,Lab 2 Record,Lab 2 Test,Lab 2 Present\n${STUDENT.loginId},,,\n`)).status).toBe(200);
    expect(await lab2()).toMatchObject({ recordMark, testMark, present });
  });

  it("attendance changed by an import is in the audit log, like marks", async () => {
    const { id, present } = await lab2();
    await post(`USN,Lab 2 Present\n${STUDENT.loginId},${present ? "no" : "yes"}\n`);
    expect((await lab2()).present).toBe(!present);
    const last = await owner.markEdit.findFirst({ where: { entryId: id }, orderBy: { createdAt: "desc" } });
    expect(last).toMatchObject({ field: "present (csv)", oldValue: Number(present), newValue: Number(!present), ip: "203.0.113.7" });
  });

  it("taking a class list out of the system is recorded", async () => {
    await exportRoute.GET(new NextRequest(`https://localhost/api/export?subject=${subjectId}&batch=${batchId}`));
    expect(await events("EXPORT", batchId)).toMatchObject([{ actorUserId: teacherUser, ip: "203.0.113.7" }]);
  });
});

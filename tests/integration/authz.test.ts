/**
 * Authorization tests: run the REAL server actions and API routes against the
 * REAL (seeded) database, signed in as a chosen user, and check that forbidden
 * requests are refused and leave no trace in the database.
 *
 * Only the session is faked (there is no browser/cookie here). Everything after
 * "who is signed in" is the production code path.
 *
 * Needs the dev database running (pnpm db:up). It is re-seeded before the run,
 * so the tests always start from the same demo data and may change it freely.
 */
import { PrismaClient, type Role } from "@prisma/client";
import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";
import { sheetXml } from "../helpers/unzip";

const auth = vi.hoisted(() => ({ session: null as null | { userId: string; role: Role; name: string } }));

vi.mock("server-only", () => ({}));
vi.mock("next/cache", () => ({ revalidatePath: () => {} }));
// Server actions read the caller's IP from request headers; pretend it came from 203.0.113.7 (a documentation IP).
// cookies(): a tiny in-memory jar, so tests can see what an action set.
const jar = vi.hoisted(() => new Map<string, string>());
vi.mock("next/headers", () => ({
  headers: async () => new Headers({ "x-real-ip": "203.0.113.7" }),
  cookies: async () => ({
    get: (k: string) => (jar.has(k) ? { name: k, value: jar.get(k) } : undefined),
    set: (k: string, v: string) => void jar.set(k, v),
    delete: (k: string) => void jar.delete(k),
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
vi.mock("@/lib/session", () => ({
  getSession: async () => auth.session,
  knownDevice: async () => null,
  requireRole: async (role: Role | Role[]) => {
    const s = auth.session;
    if (!s) throw new Error("REDIRECT /login");
    if (!([role].flat().includes(s.role) || s.role === "ADMIN")) throw new Error("REDIRECT home");
    return s;
  },
}));

const { db } = await import("@/lib/db"); // the app's own login: labledger_app
// Test SETUP needs powers the app deliberately doesn't have (creating users, sheets...): use the owner.
const owner = new PrismaClient({ datasourceUrl: process.env.DATABASE_OWNER_URL });
// A raw student-role connection, to test row-level security directly.
const studentRole = new PrismaClient({ datasourceUrl: process.env.DATABASE_STUDENT_URL });
const { updateEntry, startLab, lockLab, unlockLab } = await import("@/app/actions/teacher");
const { login } = await import("@/app/actions/auth");
const { saveAppearance } = await import("@/app/actions/appearance");
const rateLimit = await import("@/lib/rate-limit");
const importRoute = await import("@/app/api/import/route");
const exportRoute = await import("@/app/api/export/route");
const liveRoute = await import("@/app/api/sessions/[id]/live/route");
const imageRoute = await import("@/app/api/sheets/[id]/image/route");
const studentLiveRoute = await import("@/app/api/student/live/route");
const { NextRequest } = await import("next/server");

let teacherUserId = "";
let labId = ""; // BCS103 lab 1, CSE A batch 1
let inBatch = { id: "", usn: "" }; // a CSE A batch 1 student
let outsider = { id: "", usn: "" }; // a CSE B batch 1 student (same year, different batch)
let secondYearBatch = "";
let subjectId = "";
let otherTeacherUserId = ""; // a teacher with NO subjects
let sheetId = ""; // a sheet photo belonging to student 1LL26CS001

beforeAll(async () => {
  const teacher = await db.user.findUniqueOrThrow({ where: { loginId: "teacher@labledger.dev" } });
  teacherUserId = teacher.id;
  const subject = await db.subject.findUniqueOrThrow({ where: { code: "BCS103" } });
  subjectId = subject.id;
  const batchA1 = await db.batch.findFirstOrThrow({ where: { number: 1, section: { stream: "CSE", year: 1, name: "A" } } });
  const batchB1 = await db.batch.findFirstOrThrow({ where: { number: 1, section: { stream: "CSE", year: 1, name: "B" } } });
  secondYearBatch = (await db.batch.findFirstOrThrow({ where: { section: { year: 2 } } })).id;
  labId = (await db.labSession.findFirstOrThrow({ where: { subjectId, batchId: batchA1.id, labNumber: 1 } })).id;
  inBatch = await db.student.findFirstOrThrow({ where: { batchId: batchA1.id }, orderBy: { usn: "asc" } });
  outsider = await db.student.findFirstOrThrow({ where: { batchId: batchB1.id }, orderBy: { usn: "asc" } });

  const other = await owner.user.upsert({
    where: { loginId: "other-teacher@labledger.dev" },
    update: {},
    create: { loginId: "other-teacher@labledger.dev", name: "Other Teacher", role: "TEACHER", passwordHash: "x", teacher: { create: {} } },
  });
  otherTeacherUserId = other.id;
  // Only the demo student has a login, so give the outsider one too: a second, real student account.
  await owner.user.upsert({
    where: { loginId: outsider.usn },
    update: {},
    create: { loginId: outsider.usn, name: "Outsider", role: "STUDENT", passwordHash: "x", student: { connect: { id: outsider.id } } },
  });

  const sheetOwner = await db.student.findFirstOrThrow({ where: { user: { loginId: "1LL26CS001" } } });
  const entry = await owner.labEntry.upsert({
    where: { sessionId_studentId: { sessionId: labId, studentId: sheetOwner.id } },
    update: {},
    create: { sessionId: labId, studentId: sheetOwner.id, present: true },
  });
  // The file itself doesn't exist: a caller who gets PAST authz sees "Photo missing", everyone else "Not found".
  sheetId = (
    await owner.sheet.create({
      data: { entryId: entry.id, kind: "RECORD", imagePath: "uploads/test/none.jpg", imageHash: `authz-test-${Date.now()}` },
    })
  ).id;
});

afterAll(async () => {
  await db.$disconnect();
  await owner.$disconnect();
  await studentRole.$disconnect();
});

const asTeacher = () => {
  auth.session = { userId: teacherUserId, role: "TEACHER", name: "Teacher" };
};
const asOtherTeacher = () => {
  auth.session = { userId: otherTeacherUserId, role: "TEACHER", name: "Other Teacher" };
};
const signedOut = () => {
  auth.session = null;
};
const asOtherStudent = async () => {
  // the batch-B outsider, given a login account in beforeAll
  const u = await db.user.findUniqueOrThrow({ where: { loginId: outsider.usn } });
  auth.session = { userId: u.id, role: "STUDENT", name: u.name };
};
const asStudent = async () => {
  const u = await db.user.findUniqueOrThrow({ where: { loginId: "1LL26CS001" } });
  auth.session = { userId: u.id, role: "STUDENT", name: u.name };
};

function entryForm(studentId: string, recordMark: string) {
  const f = new FormData();
  f.set("sessionId", labId);
  f.set("studentId", studentId);
  f.set("present", "on");
  for (const k of ["recordMark", "testMark", "portalMark1", "portalMark2"]) f.set(k, "");
  f.set("recordMark", recordMark);
  return f;
}

describe("updateEntry (teacher edits a mark)", () => {
  it("positive control: works for a student who IS in the lab's batch, and writes an audit entry", async () => {
    asTeacher();
    const r = await updateEntry(undefined, entryForm(inBatch.id, "2"));
    expect(r).toEqual({ ok: true });
    const e = await db.labEntry.findUniqueOrThrow({ where: { sessionId_studentId: { sessionId: labId, studentId: inBatch.id } } });
    expect(e.recordMark).toBe(2);
    expect(await db.markEdit.count({ where: { entryId: e.id, field: "recordMark", newValue: 2 } })).toBeGreaterThan(0);
  });

  it("BUG 1: refuses a student from a different batch, and writes nothing", async () => {
    asTeacher();
    const r = await updateEntry(undefined, entryForm(outsider.id, "5"));
    expect(r).toEqual({ error: "That student isn't in this lab's batch." });
    const e = await db.labEntry.findUnique({ where: { sessionId_studentId: { sessionId: labId, studentId: outsider.id } } });
    expect(e).toBeNull();
  });

  it("refuses a student account outright, and writes nothing", async () => {
    await asStudent();
    const editsBefore = await db.markEdit.count();
    expect(await updateEntry(undefined, entryForm(inBatch.id, "5"))).toEqual({ error: "Not allowed" });
    expect(await db.markEdit.count()).toBe(editsBefore);
  });

  it("refuses a teacher who doesn't teach the subject", async () => {
    asOtherTeacher();
    expect(await updateEntry(undefined, entryForm(inBatch.id, "5"))).toEqual({ error: "Not found" });
  });
});

describe("startLab", () => {
  it("BUG 2: refuses a batch from the wrong year for the subject", async () => {
    asTeacher();
    const f = new FormData();
    f.set("subjectId", subjectId);
    f.set("batchId", secondYearBatch);
    f.set("labNumber", "12");
    await expect(startLab(f)).rejects.toThrow("That batch doesn't take this subject");
    expect(await db.labSession.count({ where: { subjectId, batchId: secondYearBatch } })).toBe(0);
  });
});

describe("CSV import", () => {
  async function post(csv: string, batchId: string) {
    const f = new FormData();
    f.set("file", new File([csv], "marks.csv", { type: "text/csv" }));
    f.set("subject", subjectId);
    f.set("batch", batchId);
    return importRoute.POST(new Request("https://localhost/api/import", { method: "POST", body: f }));
  }

  it("BUG 5: one bad row rejects the WHOLE file; earlier good rows are not saved", async () => {
    asTeacher();
    const lab = await db.labSession.findUniqueOrThrow({ where: { id: labId } });
    const before = await db.labEntry.findMany({ where: { sessionId: lab.id }, orderBy: { id: "asc" } });
    const editsBefore = await db.markEdit.count();

    // row 1 is valid (would change a mark), row 2 has 9 when marks are out of 5
    const csv = `USN,Lab 1 Record\n${inBatch.usn},0\n1LL26CS002,9\n`;
    const res = await post(csv, lab.batchId);
    expect(res.status).toBe(400);
    expect((await res.json()).error).toMatch(/Nothing was imported/);

    const after = await db.labEntry.findMany({ where: { sessionId: lab.id }, orderBy: { id: "asc" } });
    expect(after.map((e) => e.recordMark)).toEqual(before.map((e) => e.recordMark));
    expect(await db.markEdit.count()).toBe(editsBefore);
  });

  it("BUG 2: refuses a batch from the wrong year", async () => {
    asTeacher();
    const res = await post(`USN,Lab 1 Record\n${inBatch.usn},3\n`, secondYearBatch);
    expect(res.status).toBe(404);
    expect((await res.json()).error).toBe("That batch doesn't take this subject");
  });

  it("refuses a teacher who doesn't teach the subject, and writes nothing", async () => {
    asOtherTeacher();
    const editsBefore = await db.markEdit.count();
    const res = await post(
      `USN,Lab 1 Record\n${inBatch.usn},5\n`,
      (await db.labSession.findUniqueOrThrow({ where: { id: labId } })).batchId,
    );
    expect(res.status).toBe(403);
    expect(await db.markEdit.count()).toBe(editsBefore);
  });

  it("refuses a signed-out caller with 401", async () => {
    signedOut();
    const res = await post(`USN,Lab 1 Record\n${inBatch.usn},5\n`, "x");
    expect(res.status).toBe(401);
  });

  it("refuses a student", async () => {
    await asStudent();
    const res = await post(`USN,Lab 1 Record\n${inBatch.usn},5\n`, "x");
    expect(res.status).toBe(403);
  });
});

describe("Excel export", () => {
  const get = async (batchId?: string) => {
    const batch = batchId ?? (await db.labSession.findUniqueOrThrow({ where: { id: labId } })).batchId;
    return exportRoute.GET(new NextRequest(`https://localhost/api/export?subject=${subjectId}&batch=${batch}`));
  };

  it("positive control: the subject's teacher gets the spreadsheet", async () => {
    asTeacher();
    const res = await get();
    expect(res.status).toBe(200);
    expect(await sheetXml(res)).toContain(inBatch.usn);
  });

  it("refuses a teacher of another subject (no class list leaks)", async () => {
    asOtherTeacher();
    const res = await get();
    expect(res.status).toBe(403);
    expect(await res.text()).not.toContain(inBatch.usn);
  });

  it("refuses a student", async () => {
    await asStudent();
    expect((await get()).status).toBe(403);
  });

  it("refuses a batch from the wrong year", async () => {
    asTeacher();
    expect((await get(secondYearBatch)).status).toBe(404);
  });
});

describe("live roster (teacher QR screen)", () => {
  const get = () => liveRoute.GET(new Request("https://localhost"), { params: Promise.resolve({ id: labId }) });

  it("positive control: a teacher of the subject gets an answer", async () => {
    asTeacher();
    expect((await get()).status).toBe(200);
  });

  it("answers 404 to a teacher of another subject, so they can't even confirm the lab exists", async () => {
    asOtherTeacher();
    const res = await get();
    expect(res.status).toBe(404);
    expect(JSON.stringify(await res.json())).not.toContain(inBatch.usn);
  });

  it("refuses a student (the roster and QR token are teacher-only)", async () => {
    await asStudent();
    const res = await get();
    expect(res.status).toBe(403);
    expect(await res.json()).not.toHaveProperty("token");
  });
});

describe("sheet photo", () => {
  const get = async () => {
    const res = await imageRoute.GET(new Request("https://localhost"), { params: Promise.resolve({ id: sheetId }) });
    return { status: res.status, error: ((await res.json()) as { error: string }).error };
  };

  it("positive control: the student who took it gets past authz", async () => {
    await asStudent();
    expect(await get()).toEqual({ status: 404, error: "Photo missing" });
  });

  it("positive control: the subject's teacher gets past authz", async () => {
    asTeacher();
    expect(await get()).toEqual({ status: 404, error: "Photo missing" });
  });

  it("IDOR: another student asking for this sheet id gets Not found", async () => {
    await asOtherStudent();
    expect(await get()).toEqual({ status: 404, error: "Not found" });
  });

  it("a teacher of another subject gets Not found", async () => {
    asOtherTeacher();
    expect(await get()).toEqual({ status: 404, error: "Not found" });
  });

  it("a signed-out caller gets 401", async () => {
    signedOut();
    expect((await get()).status).toBe(401);
  });
});

describe("student lab reminder", () => {
  it("positive control: a student gets an answer", async () => {
    await asStudent();
    expect((await studentLiveRoute.GET()).status).toBe(200);
  });

  it("refuses a teacher (it's a student-only endpoint)", async () => {
    asTeacher();
    expect((await studentLiveRoute.GET()).status).toBe(403);
  });

  it("refuses a signed-out caller with 401", async () => {
    signedOut();
    expect((await studentLiveRoute.GET()).status).toBe(401);
  });
});

describe("input validation (zod) on the real routes", () => {
  it("updateEntry refuses a decimal mark and writes nothing", async () => {
    asTeacher();
    const editsBefore = await db.markEdit.count();
    expect(await updateEntry(undefined, entryForm(inBatch.id, "2.5"))).toEqual({
      error: "Marks must be whole numbers (the code mark may have one decimal, like 3.5).",
    });
    expect(await updateEntry(undefined, entryForm(inBatch.id, "1e0"))).toEqual({
      error: "Marks must be whole numbers (the code mark may have one decimal, like 3.5).",
    });
    expect(await db.markEdit.count()).toBe(editsBefore);
  });

  it("CSV import refuses a mark written as 1e0 (Number() would have read it as 1)", async () => {
    asTeacher();
    const batchId = (await db.labSession.findUniqueOrThrow({ where: { id: labId } })).batchId;
    const f = new FormData();
    f.set("file", new File([`USN,Lab 1 Record\n${inBatch.usn},1e0\n`], "m.csv", { type: "text/csv" }));
    f.set("subject", subjectId);
    f.set("batch", batchId);
    const res = await importRoute.POST(new Request("https://localhost/api/import", { method: "POST", body: f }));
    expect(res.status).toBe(400);
    expect((await res.json()).error).toMatch(/Nothing was imported/);
  });

  it("export answers 400 to a malformed id before touching the database", async () => {
    asTeacher();
    const res = await exportRoute.GET(new NextRequest(`https://localhost/api/export?subject=${subjectId}&batch=../../etc`));
    expect(res.status).toBe(400);
  });

  it("sheet photo answers 400 to a malformed id", async () => {
    asTeacher();
    const res = await imageRoute.GET(new Request("https://localhost"), { params: Promise.resolve({ id: "x y" }) });
    expect(res.status).toBe(400);
  });
});

describe("audit log is append-only (enforced by Postgres, not just our code)", () => {
  it("records who, when, from where, and why", async () => {
    asTeacher();
    const f = entryForm(inBatch.id, "4");
    f.set("reason", "rechecked the record book");
    expect(await updateEntry(undefined, f)).toEqual({ ok: true });
    const last = await db.markEdit.findFirstOrThrow({ orderBy: { createdAt: "desc" } });
    expect(last).toMatchObject({ field: "recordMark", newValue: 4, reason: "rechecked the record book", ip: "203.0.113.7" });
    expect(last.teacherId).toBeTruthy();
  });

  it("layer 1: the app's login has no UPDATE / DELETE / TRUNCATE right on the audit log at all", async () => {
    const row = await db.markEdit.findFirstOrThrow();
    await expect(db.markEdit.update({ where: { id: row.id }, data: { newValue: 0 } })).rejects.toThrow(/permission denied/);
    await expect(db.markEdit.deleteMany()).rejects.toThrow(/permission denied/);
    await expect(db.$executeRawUnsafe('TRUNCATE "MarkEdit" CASCADE')).rejects.toThrow(/permission denied/);
  });

  it("layer 2: even the OWNER is stopped by the trigger", async () => {
    const before = await owner.markEdit.count();
    const row = await owner.markEdit.findFirstOrThrow();
    await expect(owner.markEdit.update({ where: { id: row.id }, data: { newValue: 0 } })).rejects.toThrow(/append-only/);
    await expect(owner.markEdit.deleteMany()).rejects.toThrow(/append-only/);
    await expect(owner.$executeRawUnsafe('TRUNCATE "MarkEdit" CASCADE')).rejects.toThrow(/append-only/);
    expect(await owner.markEdit.count()).toBe(before);
  });

  it("the app can't switch the triggers off (only the table owner can)", async () => {
    await expect(db.$executeRawUnsafe('ALTER TABLE "MarkEdit" DISABLE TRIGGER USER')).rejects.toThrow(/must be owner/);
  });

  it("an entry with history can't be deleted (no cascade wiping its log)", async () => {
    const row = await owner.markEdit.findFirstOrThrow();
    await expect(owner.labEntry.delete({ where: { id: row.entryId } })).rejects.toThrow();
  });
});

describe("mark locking", () => {
  let adminUserId = "";
  beforeAll(async () => {
    adminUserId = (
      await owner.user.upsert({
        where: { loginId: "admin@labledger.dev" },
        update: {},
        create: { loginId: "admin@labledger.dev", name: "Admin", role: "ADMIN", passwordHash: "x" },
      })
    ).id;
  });
  const lockForm = (reason?: string) => {
    const f = new FormData();
    f.set("sessionId", labId);
    if (reason) f.set("reason", reason);
    return f;
  };

  it("a teacher of another subject can't lock it", async () => {
    asOtherTeacher();
    expect(await lockLab(undefined, lockForm())).toEqual({ error: "Not found" });
  });

  it("the subject's teacher locks a closed lab, and it's logged", async () => {
    asTeacher();
    expect(await lockLab(undefined, lockForm())).toEqual({ ok: true });
    expect((await db.labSession.findUniqueOrThrow({ where: { id: labId } })).lockedAt).not.toBeNull();
    expect(await db.auditEvent.count({ where: { action: "LAB_LOCK", targetId: labId, ip: "203.0.113.7" } })).toBe(1);
  });

  it("a locked lab refuses mark edits (app check)", async () => {
    asTeacher();
    expect(await updateEntry(undefined, entryForm(inBatch.id, "1"))).toEqual({
      error: "This lab's marks are locked. Ask an admin to unlock it.",
    });
  });

  it("a locked lab refuses mark edits even straight to the database (trigger)", async () => {
    const e = await db.labEntry.findFirstOrThrow({ where: { sessionId: labId } });
    await expect(db.labEntry.update({ where: { id: e.id }, data: { recordMark: 0 } })).rejects.toThrow(/locked/);
  });

  it("CSV import into a locked lab is refused whole", async () => {
    asTeacher();
    const f = new FormData();
    f.set("file", new File([`USN,Lab 1 Record\n${inBatch.usn},5\n`], "m.csv", { type: "text/csv" }));
    f.set("subject", subjectId);
    f.set("batch", (await db.labSession.findUniqueOrThrow({ where: { id: labId } })).batchId);
    const res = await importRoute.POST(new Request("https://localhost/api/import", { method: "POST", body: f }));
    expect(res.status).toBe(409);
  });

  it("a teacher can't unlock; an admin can't unlock without a reason", async () => {
    asTeacher();
    expect(await unlockLab(undefined, lockForm("because I want to"))).toEqual({ error: "Only an admin can unlock marks." });
    auth.session = { userId: adminUserId, role: "ADMIN", name: "Admin" };
    expect((await unlockLab(undefined, lockForm()))?.error).toBeTruthy();
  });

  it("an admin unlocks with a reason, and the reason is logged", async () => {
    auth.session = { userId: adminUserId, role: "ADMIN", name: "Admin" };
    expect(await unlockLab(undefined, lockForm("portal upload had a typo"))).toEqual({ ok: true });
    expect((await db.labSession.findUniqueOrThrow({ where: { id: labId } })).lockedAt).toBeNull();
    expect(await db.auditEvent.count({ where: { action: "LAB_UNLOCK", targetId: labId, reason: "portal upload had a typo" } })).toBe(1);
  });
});

describe("rate limits", () => {
  const loginForm = (loginId: string, password: string) => {
    const f = new FormData();
    f.set("role", "TEACHER");
    f.set("loginId", loginId);
    f.set("password", password);
    return f;
  };

  it("5 wrong passwords lock that account for a while, even for the RIGHT password", async () => {
    rateLimit.resetAll();
    signedOut();
    for (let i = 0; i < 5; i++)
      expect(await login(undefined, loginForm("teacher@labledger.dev", "guess"))).toEqual({ error: "That ID and password don't match." });
    const r = await login(undefined, loginForm("teacher@labledger.dev", "teacher123"));
    expect(r?.error).toMatch(/Too many sign-in attempts/);
  });

  it("the lock is per account: another account still works normally", async () => {
    expect(await login(undefined, loginForm("other-teacher@labledger.dev", "guess"))).toEqual({
      error: "That ID and password don't match.",
    });
  });

  it("an ID that doesn't exist is limited the same way (the limit doesn't reveal which IDs are real)", async () => {
    for (let i = 0; i < 5; i++) await login(undefined, loginForm("nobody@labledger.dev", "x"));
    expect((await login(undefined, loginForm("nobody@labledger.dev", "x")))?.error).toMatch(/Too many/);
    rateLimit.resetAll();
  });
});

describe("Excel export: formula injection", () => {
  it("a cell starting with = is exported as a text cell, never a formula, so Excel won't run it", async () => {
    asTeacher();
    const lab = await db.labSession.findUniqueOrThrow({ where: { id: labId } });
    // Booby-trap a name for this test only, and always put the real one back,
    // so the demo data never keeps it (it used to show up in the app afterwards).
    const { name } = await owner.student.findUniqueOrThrow({ where: { id: inBatch.id }, select: { name: true } });
    await owner.student.update({ where: { id: inBatch.id }, data: { name: '=HYPERLINK("https://evil.example","click")' } });
    try {
      const res = await exportRoute.GET(new NextRequest(`https://localhost/api/export?subject=${subjectId}&batch=${lab.batchId}`));
      const sheet = await sheetXml(res);
      // Written as an inline string (XML-escaped), so Excel shows it as text.
      expect(sheet).toContain('t="inlineStr"');
      expect(sheet).toContain("=HYPERLINK(&quot;https://evil.example&quot;,&quot;click&quot;)");
      expect(sheet).not.toContain("<f>"); // no formula cells at all
    } finally {
      await owner.student.update({ where: { id: inBatch.id }, data: { name } });
    }
  });
});

describe("least privilege: what the app's own login can't do", () => {
  it.each([
    ["drop a table", 'DROP TABLE "LabEntry"'],
    ["change the schema", 'ALTER TABLE "LabEntry" ADD COLUMN x int'],
    ["create a login", "CREATE ROLE sneaky LOGIN"],
    ["empty a table", 'TRUNCATE "LabEntry" CASCADE'],
    ["delete entries", 'DELETE FROM "LabEntry"'],
    ["create a user", `INSERT INTO "User" (id, "loginId", name, role, "passwordHash") VALUES ('x','x','x','ADMIN','x')`],
  ])("can't %s", async (_, sql) => {
    await expect(db.$executeRawUnsafe(sql)).rejects.toThrow(/permission denied|must be owner/);
  });
});

describe("row-level security: the student database role", () => {
  const as = async <T>(loginId: string, fn: (tx: Parameters<Parameters<typeof studentRole.$transaction>[0]>[0]) => Promise<T>) => {
    const u = await owner.user.findUniqueOrThrow({ where: { loginId } });
    return studentRole.$transaction(async (tx) => {
      await tx.$executeRaw`SELECT set_config('app.user_id', ${u.id}, true)`;
      return fn(tx);
    });
  };

  it("with no user set, it sees NOTHING (fails closed)", async () => {
    expect(await studentRole.labEntry.count()).toBe(0);
    expect(await studentRole.student.count()).toBe(0);
    expect(await studentRole.sheet.count()).toBe(0);
  });

  it("sees only its own student row and own entries, even when asking for everything", async () => {
    const r = await as("1LL26CS001", async (tx) => ({
      students: await tx.student.findMany({ select: { usn: true } }),
      entryOwners: [...new Set((await tx.labEntry.findMany({ select: { studentId: true } })).map((e) => e.studentId))],
    }));
    expect(r.students.map((s) => s.usn)).toEqual(["1LL26CS001"]);
    const me = await owner.student.findFirstOrThrow({ where: { usn: "1LL26CS001" } });
    expect(r.entryOwners).toEqual([me.id]);
  });

  it("asking for a classmate's entry by id returns nothing (IDOR blocked by the database)", async () => {
    const classmate = await owner.labEntry.findFirstOrThrow({ where: { NOT: { student: { usn: "1LL26CS001" } } } });
    expect(await as("1LL26CS001", (tx) => tx.labEntry.findUnique({ where: { id: classmate.id } }))).toBeNull();
  });

  it("can't write an entry for someone else", async () => {
    await expect(
      as("1LL26CS001", (tx) => tx.labEntry.create({ data: { sessionId: labId, studentId: outsider.id, present: true } })),
    ).rejects.toThrow(/row-level security/);
  });

  it("can't read logins, teachers or the audit log at all", async () => {
    await expect(as("1LL26CS001", (tx) => tx.user.findMany())).rejects.toThrow(/permission denied/);
    await expect(as("1LL26CS001", (tx) => tx.markEdit.findMany())).rejects.toThrow(/permission denied/);
    await expect(as("1LL26CS001", (tx) => tx.teacher.findMany())).rejects.toThrow(/permission denied/);
  });

  it("class average data: marks with no ids or names, own batch only", async () => {
    const rows = await as(
      "1LL26CS001",
      (tx) => tx.$queryRaw<Record<string, unknown>[]>`SELECT * FROM labledger_classmate_marks(${subjectId})`,
    );
    expect(rows.length).toBeGreaterThan(0);
    expect(Object.keys(rows[0] ?? {}).sort()).toEqual([
      "code_mark",
      "lab_number",
      "portal_mark1",
      "portal_mark2",
      "present",
      "record_mark",
      "test_mark",
    ]);
    // without a signed-in student it returns nothing
    expect(await studentRole.$queryRaw<unknown[]>`SELECT * FROM labledger_classmate_marks(${subjectId})`).toEqual([]);
  });
});

describe("appearance settings", () => {
  const prefsOf = (usn: string) => owner.studentPreference.findFirst({ where: { student: { usn } } });

  it("a student saves their own look; it lands on THEIR row only", async () => {
    await asStudent();
    const look = {
      theme: "LIGHT",
      backdrop: "RIPPLE",
      palette: "OCEAN",
      font: "READABLE",
      corners: "ROUND",
      strength: "VIVID",
      textSize: "LARGE",
      pulses: false,
    };
    expect(await saveAppearance(look)).toEqual({ ok: true });
    expect(await prefsOf("1LL26CS001")).toMatchObject(look);
    const { getAppearance } = await import("@/lib/appearance-server");
    expect(await getAppearance()).toEqual({ ...look, audience: "student" }); // exactly the look: no row id or dates
    expect(await prefsOf(outsider.usn)).toBeNull();
  });

  it("the database fills in the same defaults as the app (the two lists can't drift apart)", async () => {
    const { DEFAULT_APPEARANCE } = await import("@/lib/appearance");
    const row = await owner.studentPreference.create({ data: { studentId: outsider.id }, omit: { studentId: true, updatedAt: true } });
    await owner.studentPreference.delete({ where: { studentId: outsider.id } });
    expect(row).toEqual(DEFAULT_APPEARANCE);
    expect(row.font).toBe("BOOKISH");
  });

  it("there is no student id to swap: extra keys are refused, not ignored", async () => {
    await asStudent();
    const r = await saveAppearance({ backdrop: "FIGURES", studentId: outsider.id });
    expect(r.ok).toBe(false);
    expect(await prefsOf(outsider.usn)).toBeNull();
  });

  it("refuses values outside the lists (app check) and the database refuses them too", async () => {
    await asStudent();
    const bad = [{ backdrop: "<script>" }, { backdrop: "MAZE" }, { palette: "HOTPINK" }, { theme: 1 }, { pulses: "yes" }];
    const badNew = [{ font: "COMIC" }, { corners: "soft" }, { strength: 3 }, { textSize: "HUGE" }];
    for (const input of [...bad, ...badNew, {}, null, "FIELD"]) expect((await saveAppearance(input)).ok).toBe(false);
    const me = await owner.student.findFirstOrThrow({ where: { usn: "1LL26CS001" } });
    await expect(owner.$executeRaw`UPDATE "StudentPreference" SET backdrop = 'NOPE' WHERE "studentId" = ${me.id}`).rejects.toThrow(
      /invalid input value for enum/,
    );
  });

  it("a teacher can pick light/dark and colours, nothing else", async () => {
    asTeacher();
    jar.clear();
    const before = await owner.studentPreference.count();
    expect(await saveAppearance({ theme: "LIGHT" })).toEqual({ ok: true });
    expect(await saveAppearance({ palette: "MINT" })).toEqual({ ok: true });
    expect(jar.get("ll_theme")).toBe("LIGHT");
    expect(jar.get("ll_palette")).toBe("MINT");
    // a background or pulses from a teacher are refused on the server, even sent by hand,
    // and a refused mixed request changes nothing at all (not even its allowed part)
    const studentOnly = [{ backdrop: "MARBLE" }, { pulses: false }, { font: "BOOKISH" }, { corners: "SHARP" }, { strength: "QUIET" }];
    const mixed = [{ textSize: "LARGE" }, { theme: "DARK", backdrop: "FIGURES" }, { palette: "OCEAN", pulses: true }];
    for (const look of [...studentOnly, ...mixed]) expect((await saveAppearance(look)).ok).toBe(false);
    expect(jar.get("ll_theme")).toBe("LIGHT");
    expect(jar.get("ll_palette")).toBe("MINT");
    expect([jar.get("ll_backdrop"), jar.get("ll_pulses")]).toEqual([undefined, undefined]);
    // a value outside the list is refused too
    expect((await saveAppearance({ palette: "HOTPINK" })).ok).toBe(false);
    expect(await owner.studentPreference.count()).toBe(before);
  });

  it("a teacher's colour cookie is read back only if it's one of the choices", async () => {
    const { getAppearance } = await import("@/lib/appearance-server");
    asTeacher();
    jar.clear();
    jar.set("ll_palette", "SUNSET");
    expect(await getAppearance()).toMatchObject({ audience: "staff", palette: "SUNSET", backdrop: "FIELD", theme: "DARK" });
    jar.set("ll_palette", "<script>"); // a hand-edited cookie is just ignored
    expect(await getAppearance()).toMatchObject({ audience: "staff", palette: "INK" });
    signedOut();
    jar.set("ll_palette", "SUNSET"); // signed out: no colours, whatever the cookie says
    expect(await getAppearance()).toMatchObject({ audience: "guest", palette: "INK", theme: "DARK" }); // dark first
  });

  it("signed out: only a theme cookie, nothing in the database", async () => {
    signedOut();
    const before = await owner.studentPreference.count();
    expect((await saveAppearance({ palette: "MINT" })).ok).toBe(false);
    expect(await owner.studentPreference.count()).toBe(before);
  });

  it("RLS: the student role can't read or write a classmate's preferences", async () => {
    await asOtherStudent();
    expect(await saveAppearance({ backdrop: "FIGURES" })).toEqual({ ok: true });
    const mine = await owner.user.findUniqueOrThrow({ where: { loginId: "1LL26CS001" } });
    const other = await owner.studentPreference.findFirstOrThrow({ where: { student: { usn: outsider.usn } } });
    const r = await studentRole.$transaction(async (tx) => {
      await tx.$executeRaw`SELECT set_config('app.user_id', ${mine.id}, true)`;
      return {
        seen: await tx.studentPreference.findMany({ select: { studentId: true } }),
        changed: await tx.studentPreference.updateMany({ where: { studentId: other.studentId }, data: { backdrop: "STILL" } }),
      };
    });
    expect(r.seen.map((p) => p.studentId)).not.toContain(other.studentId);
    expect(r.changed.count).toBe(0);
    expect((await owner.studentPreference.findUniqueOrThrow({ where: { studentId: other.studentId } })).backdrop).toBe("FIGURES");
  });

  it("the app's own login can't touch preferences at all (only student requests do)", async () => {
    await expect(db.studentPreference.findMany()).rejects.toThrow(/permission denied/);
  });
});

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
import type { Role } from "@prisma/client";
import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";

const auth = vi.hoisted(() => ({ session: null as null | { userId: string; role: Role; name: string } }));

vi.mock("server-only", () => ({}));
vi.mock("next/cache", () => ({ revalidatePath: () => {} }));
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
  requireRole: async (role: Role | Role[]) => {
    const s = auth.session;
    if (!s) throw new Error("REDIRECT /login");
    if (!([role].flat().includes(s.role) || s.role === "ADMIN")) throw new Error("REDIRECT home");
    return s;
  },
}));

const { db } = await import("@/lib/db");
const { updateEntry, startLab } = await import("@/app/actions/teacher");
const importRoute = await import("@/app/api/import/route");

let teacherUserId = "";
let labId = ""; // BCS103 lab 1, CSE A batch 1
let inBatch = { id: "", usn: "" }; // a CSE A batch 1 student
let outsider = { id: "", usn: "" }; // a CSE B batch 1 student (same year, different batch)
let secondYearBatch = "";
let subjectId = "";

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
});

afterAll(async () => {
  await db.$disconnect();
});

const asTeacher = () => {
  auth.session = { userId: teacherUserId, role: "TEACHER", name: "Teacher" };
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

  it("refuses a student account outright", async () => {
    await asStudent();
    await expect(updateEntry(undefined, entryForm(inBatch.id, "5"))).rejects.toThrow(/REDIRECT/);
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
    expect(res.status).toBe(400);
  });

  it("refuses a student", async () => {
    await asStudent();
    const res = await post(`USN,Lab 1 Record\n${inBatch.usn},5\n`, "x");
    expect(res.status).toBe(403);
  });
});

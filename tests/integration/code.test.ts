/**
 * The C compiler's security and grading rules, through the REAL server actions and
 * the REAL database (row-level security, grants, triggers). Only two things are faked:
 *   - who is signed in (no browser here)
 *   - the sandbox: a stand-in runC that "passes" a test when the code says so, so
 *     marks are predictable. The real container is covered by the smoke run and
 *     tests/unit/judge.test.ts (its locks).
 * Uses Lab 11 of BCS103 so it can't collide with the demo data or authz.test.ts.
 */
import { PrismaClient, type Role } from "@prisma/client";
import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";

const auth = vi.hoisted(() => ({ session: null as null | { userId: string; role: Role; name: string } }));
vi.mock("server-only", () => ({}));
vi.mock("next/cache", () => ({ revalidatePath: () => {} }));
vi.mock("next/headers", () => ({
  headers: async () => new Headers({ "x-real-ip": "203.0.113.9" }),
  cookies: async () => ({ get: () => undefined, set: () => {} }),
}));
vi.mock("@/lib/session", () => ({ getSession: async () => auth.session }));

/** Fake sandbox. Code "ALL" answers every input correctly; "HALF" only inputs ending in 1 or 2; "NOPE" doesn't compile. */
const seen = vi.hoisted(() => ({ inputs: [] as string[][] }));
vi.mock("@/lib/runner/podman", async (orig) => ({
  ...(await orig<typeof import("@/lib/runner/podman")>()),
  runC: async (code: string, inputs: string[]) => {
    seen.inputs.push(inputs);
    if (code.includes("NOPE")) return { compiled: false, compileLog: "main.c:1: error: expected ';'", tests: [] };
    return {
      compiled: true,
      compileLog: "",
      tests: inputs.map((input, i) => ({
        name: String(i).padStart(3, "0"),
        exitCode: 0,
        stdout: code.includes("ALL") || (code.includes("HALF") && /[12]$/.test(input)) ? `out:${input}` : "wrong",
        stderr: "",
      })),
    };
  },
}));

const { db } = await import("@/lib/db");
const owner = new PrismaClient({ datasourceUrl: process.env.DATABASE_OWNER_URL });
const studentRole = new PrismaClient({ datasourceUrl: process.env.DATABASE_STUDENT_URL });
const { runCode, submitCode } = await import("@/app/actions/code");
const { saveProblem, importProblems } = await import("@/app/actions/problems");
const { adjustCodeMark } = await import("@/app/actions/teacher");

const LAB = 11;
let subjectId = "";
let me = { userId: "", studentId: "" };
let other = { userId: "", studentId: "" }; // a student in another batch
let sessionId = "";
let teacherUserId = "";
let strangerTeacherUserId = "";

const HIDDEN = ["h1", "h2", "h3", "h4"];
const problem = (published = true) => ({
  labNumber: LAB,
  title: "Echo",
  statement: "Print out: then the input.",
  starterCode: "",
  timeLimitMs: 2000,
  published,
  tests: [{ input: "v1", expected: "out:v1", visible: true }, ...HIDDEN.map((h) => ({ input: h, expected: `out:${h}`, visible: false }))],
});

beforeAll(async () => {
  const subject = await db.subject.findUniqueOrThrow({ where: { code: "BCS103" } });
  subjectId = subject.id;
  teacherUserId = (await db.user.findUniqueOrThrow({ where: { loginId: "teacher@labledger.dev" } })).id;
  const stranger = await owner.user.upsert({
    where: { loginId: "code-stranger@labledger.dev" },
    update: {},
    create: { loginId: "code-stranger@labledger.dev", name: "Stranger", role: "TEACHER", passwordHash: "x", teacher: { create: {} } },
  });
  strangerTeacherUserId = stranger.id;

  const u = await db.user.findUniqueOrThrow({ where: { loginId: "1LL26CS001" }, include: { student: true } });
  me = { userId: u.id, studentId: u.student?.id ?? "" };
  const batchB1 = await db.batch.findFirstOrThrow({ where: { number: 1, section: { stream: "CSE", year: 1, name: "B" } } });
  const outsider = await db.student.findFirstOrThrow({ where: { batchId: batchB1.id }, orderBy: { usn: "asc" } });
  const ou = await owner.user.upsert({
    where: { loginId: outsider.usn },
    update: {},
    create: { loginId: outsider.usn, name: "Outsider", role: "STUDENT", passwordHash: "x", student: { connect: { id: outsider.id } } },
  });
  other = { userId: ou.id, studentId: outsider.id };

  // Lab 11 open for MY batch, and I've checked in
  const mine = await db.student.findUniqueOrThrow({ where: { id: me.studentId } });
  const teacher = await db.teacher.findUniqueOrThrow({ where: { userId: teacherUserId } });
  const lab = await owner.labSession.create({
    data: { subjectId, batchId: mine.batchId, labNumber: LAB, teacherId: teacher.id, status: "OPEN", secret: "test-secret-0123456789" },
  });
  sessionId = lab.id;
  await owner.labEntry.create({ data: { sessionId, studentId: me.studentId, present: true } });
});

afterAll(async () => {
  await db.$disconnect();
  await owner.$disconnect();
  await studentRole.$disconnect();
});

const asTeacher = () => {
  auth.session = { userId: teacherUserId, role: "TEACHER", name: "T" };
};
const asStranger = () => {
  auth.session = { userId: strangerTeacherUserId, role: "TEACHER", name: "S" };
};
const asMe = () => {
  auth.session = { userId: me.userId, role: "STUDENT", name: "Me" };
};
const asOther = () => {
  auth.session = { userId: other.userId, role: "STUDENT", name: "Other" };
};
const entry = () => owner.labEntry.findUniqueOrThrow({ where: { sessionId_studentId: { sessionId, studentId: me.studentId } } });
const submits = async () => owner.codeSubmission.count({ where: { entry: { sessionId } } });

describe("teachers write problems", () => {
  it("only a teacher of the subject can save; publishing needs a hidden test", async () => {
    asStranger();
    expect((await saveProblem(subjectId, problem())).ok).toBe(false);
    asMe();
    expect((await saveProblem(subjectId, problem())).ok).toBe(false); // students certainly can't
    asTeacher();
    const noHidden = { ...problem(), tests: [{ input: "v1", expected: "out:v1", visible: true }] };
    expect((await saveProblem(subjectId, noHidden)).ok).toBe(false);
    expect(await owner.labProblem.count({ where: { subjectId, labNumber: LAB } })).toBe(0);
    expect(await saveProblem(subjectId, problem(false))).toMatchObject({ ok: true }); // a draft
  });

  it("import: refuses a file for another subject, a stranger, and bad lab numbers; all or nothing", async () => {
    asTeacher();
    const file = (subject: string, labs: number[]) =>
      JSON.stringify({ subject, problems: labs.map((l) => ({ ...problem(), labNumber: l })) });
    expect((await importProblems(subjectId, file("BCS304", [LAB]))).ok).toBe(false);
    expect((await importProblems(subjectId, file("BCS103", [LAB, 99]))).ok).toBe(false);
    expect((await importProblems(subjectId, "{not json")).ok).toBe(false);
    asStranger();
    expect((await importProblems(subjectId, file("BCS103", [LAB]))).ok).toBe(false);
    expect((await owner.labProblem.findUniqueOrThrow({ where: { subjectId_labNumber: { subjectId, labNumber: LAB } } })).published).toBe(
      false,
    );
  });
});

describe("students only see what they should", () => {
  it("a draft problem is invisible to students", async () => {
    asMe();
    expect(await runCode({ subjectId, labNumber: LAB, code: "ALL" })).toMatchObject({ ok: false });
  });

  it("after publishing: Run uses ONLY the visible examples; hidden tests never reach the reply", async () => {
    asTeacher();
    expect(await importProblems(subjectId, JSON.stringify({ subject: "BCS103", problems: [problem(true)] }))).toMatchObject({ ok: true });
    asMe();
    seen.inputs = [];
    const r = await runCode({ subjectId, labNumber: LAB, code: "ALL" });
    expect(r).toMatchObject({ ok: true, compiled: true });
    expect(seen.inputs).toEqual([["v1"]]);
    expect(JSON.stringify(r)).not.toMatch(/h[1-4]/);
  });

  it("RLS: the student database role can't read hidden tests even with a direct query", async () => {
    const rows = await studentRole.$transaction(async (tx) => {
      await tx.$executeRaw`SELECT set_config('app.user_id', ${me.userId}, true)`;
      return tx.problemTest.findMany({ where: { problem: { subjectId, labNumber: LAB } } });
    });
    expect(rows.map((t) => t.input)).toEqual(["v1"]);
  });
});

describe("Submit: marks and attempts", () => {
  it("refused for a student who isn't in that lab", async () => {
    asOther();
    expect((await submitCode({ subjectId, labNumber: LAB, code: "ALL" })).ok).toBe(false);
    expect(await submits()).toBe(0);
  });

  it("grades on the hidden tests only, and says how each went but never what they were", async () => {
    asMe();
    seen.inputs = [];
    const r = await submitCode({ subjectId, labNumber: LAB, code: "HALF" });
    expect(seen.inputs).toEqual([HIDDEN]);
    expect(r).toMatchObject({ ok: true, passed: 2, total: 4, score: 2.5, best: 2.5, attemptsLeft: 2, teacherSet: false });
    expect(JSON.stringify(r)).not.toMatch(/h[1-4]|out:/);
    expect((await entry()).codeMark).toBe(2.5);
    // the breakdown is kept for the teacher's review
    const sub = await owner.codeSubmission.findFirstOrThrow({ where: { entry: { sessionId } } });
    expect((sub.results as { mistake: string }[]).map((x) => x.mistake)).toEqual(["NONE", "NONE", "WRONG", "WRONG"]);
  });

  it("a program that doesn't compile doesn't use an attempt", async () => {
    asMe();
    const r = await submitCode({ subjectId, labNumber: LAB, code: "NOPE" });
    expect(r).toMatchObject({ ok: true, compiled: false, attemptsLeft: 2 });
    expect(await submits()).toBe(1);
  });

  it("teacher adjustment: only this subject's teacher, only with a reason", async () => {
    asStranger();
    expect((await adjustCodeMark({ sessionId, studentId: me.studentId, mark: "1", reason: "nope" })).ok).toBe(false);
    asTeacher();
    expect((await adjustCodeMark({ sessionId, studentId: me.studentId, mark: "1", reason: "" })).ok).toBe(false);
    expect((await adjustCodeMark({ sessionId, studentId: me.studentId, mark: "9", reason: "too high" })).ok).toBe(false);
    expect(await adjustCodeMark({ sessionId, studentId: me.studentId, mark: "1", reason: "copied the answer" })).toEqual({ ok: true });
    expect(await entry()).toMatchObject({ codeMark: 1, codeMarkByTeacher: true });
  });

  it("a hand-set mark stands: a better Submit later is recorded but doesn't replace it", async () => {
    asMe();
    expect(await submitCode({ subjectId, labNumber: LAB, code: "ALL" })).toMatchObject({ ok: true, score: 5, best: 1, teacherSet: true });
    expect((await entry()).codeMark).toBe(1);
  });

  it("handing it back to the rubric restores the best Submit", async () => {
    asTeacher();
    expect(await adjustCodeMark({ sessionId, studentId: me.studentId, mark: "", reason: "rechecked, my mistake" })).toEqual({ ok: true });
    expect(await entry()).toMatchObject({ codeMark: 5, codeMarkByTeacher: false });
  });

  it("the best attempt counts: a worse one later doesn't lower the mark", async () => {
    asMe();
    expect(await submitCode({ subjectId, labNumber: LAB, code: "HALF" })).toMatchObject({ ok: true, score: 2.5, best: 5, attemptsLeft: 0 });
    expect((await entry()).codeMark).toBe(5);
  });

  it("3 attempts at most; the database refuses a 4th even if the app were bypassed", async () => {
    asMe();
    expect((await submitCode({ subjectId, labNumber: LAB, code: "ALL" })).ok).toBe(false);
    expect(await submits()).toBe(3);
    const e = await entry();
    const p = await owner.labProblem.findUniqueOrThrow({ where: { subjectId_labNumber: { subjectId, labNumber: LAB } } });
    await expect(
      owner.codeSubmission.create({
        data: { entryId: e.id, problemId: p.id, attemptNo: 4, code: "x", verdict: "PASSED", passed: 1, total: 1, score: 5 },
      }),
    ).rejects.toThrow(/codesubmission_attempt_range3/);
  });

  it("history can't be rewritten: no UPDATE for anyone, no write at all for the app role", async () => {
    await expect(owner.codeSubmission.updateMany({ where: { entry: { sessionId } }, data: { score: 5 } })).rejects.toThrow(/append-only/);
    await expect(db.codeSubmission.deleteMany({ where: { entry: { sessionId } } })).rejects.toThrow(/permission denied/);
  });

  it("closed or locked lab: Submit is refused and the mark can't change", async () => {
    await owner.labSession.update({ where: { id: sessionId }, data: { status: "CLOSED", lockedAt: new Date() } });
    asMe();
    expect((await submitCode({ subjectId, labNumber: LAB, code: "ALL" })).ok).toBe(false);
    await expect(owner.labEntry.update({ where: { id: (await entry()).id }, data: { codeMark: 1 } })).rejects.toThrow(/locked/);
    expect((await entry()).codeMark).toBe(5);
  });

  it("input limits: oversized code is refused before anything runs", async () => {
    asMe();
    seen.inputs = [];
    expect((await runCode({ subjectId, labNumber: LAB, code: "x".repeat(70_000) })).ok).toBe(false);
    expect((await runCode({ subjectId, labNumber: LAB, code: "ALL", extra: 1 })).ok).toBe(false); // unknown keys refused
    expect(seen.inputs).toEqual([]);
  });
});

"use server";
/**
 * Teachers write each lab's C problem and its tests, in the app or from a file.
 *
 * Checks (server-side, every call):
 *   - teacherSubject(): signed in as a teacher of THIS subject (admin: any subject)
 *   - zod shapes with size limits (src/lib/problems.ts); the lab number must exist
 *     in the subject; an imported file must name the same subject it's imported into
 *   - rate limit per teacher, and every save goes in the audit log
 */
import { revalidatePath } from "next/cache";
import { z } from "zod";
import { AuthzError, teacherSubject } from "@/lib/authz";
import { db } from "@/lib/db";
import { ProblemFile, ProblemInput } from "@/lib/problems";
import { hit, RULES } from "@/lib/rate-limit";
import { DEFAULT_RUBRIC, gradeTest, mistakeText } from "@/lib/runner/judge";
import { runC } from "@/lib/runner/podman";
import { Id } from "@/lib/validation";

export type ProblemSaveResult = { ok: true; message: string } | { ok: false; error: string };

type Tx = Parameters<Parameters<typeof db.$transaction>[0]>[0];

async function writeProblem(tx: Tx, subjectId: string, teacherId: string, p: ProblemInput) {
  const fields = {
    title: p.title,
    statement: p.statement,
    starterCode: p.starterCode,
    timeLimitMs: p.timeLimitMs,
    formatCredit: p.formatCredit,
    partialCredit: p.partialCredit,
    warningPenalty: p.warningPenalty,
    published: p.published,
    updatedById: teacherId,
  };
  const problem = await tx.labProblem.upsert({
    where: { subjectId_labNumber: { subjectId, labNumber: p.labNumber } },
    create: { subjectId, labNumber: p.labNumber, ...fields },
    update: fields,
  });
  // tests are replaced as a set: simpler than diffing, and positions stay 1..n
  await tx.problemTest.deleteMany({ where: { problemId: problem.id } });
  await tx.problemTest.createMany({
    data: p.tests.map((t, i) => ({
      problemId: problem.id,
      position: i + 1,
      input: t.input,
      expected: t.expected,
      visible: t.visible,
      weight: t.weight,
    })),
  });
  return problem;
}

async function guard(subjectId: string) {
  const ctx = await teacherSubject(subjectId); // throws AuthzError unless this is their subject
  if (!hit(`problem-write:${ctx.session.userId}`, RULES.problemWrite).ok) {
    throw new AuthzError(403, "Too many saves in a short time. Wait a few minutes.");
  }
  return ctx;
}

function failure(e: unknown): ProblemSaveResult {
  if (e instanceof AuthzError) return { ok: false, error: e.status === 403 ? e.message : "That subject isn't one of yours." };
  throw e;
}

export async function saveProblem(subjectIdRaw: unknown, raw: unknown): Promise<ProblemSaveResult> {
  const subjectId = Id.safeParse(subjectIdRaw);
  const parsed = ProblemInput.safeParse(raw);
  if (!subjectId.success) return { ok: false, error: "Unknown subject." };
  if (!parsed.success) return { ok: false, error: parsed.error.issues[0]?.message ?? "Some fields aren't filled in correctly." };
  try {
    const { session, teacher, subject } = await guard(subjectId.data);
    const p = parsed.data;
    if (p.labNumber > subject.labCount) return { ok: false, error: `${subject.name} has ${subject.labCount} labs.` };
    await db.$transaction(async (tx) => {
      const problem = await writeProblem(tx, subject.id, teacher.id, p);
      await tx.auditEvent.create({
        data: {
          actorUserId: session.userId,
          action: "PROBLEM_SAVE",
          targetType: "LabProblem",
          targetId: problem.id,
          reason: `Lab ${p.labNumber}`,
        },
      });
    });
    revalidatePath(`/teacher/${subject.code.toLowerCase()}/problems`);
    return { ok: true, message: p.published ? `Lab ${p.labNumber} saved and published.` : `Lab ${p.labNumber} saved as a draft.` };
  } catch (e) {
    return failure(e);
  }
}

const MAX_FILE = 1024 * 1024;

export async function importProblems(subjectIdRaw: unknown, fileText: unknown): Promise<ProblemSaveResult> {
  const subjectId = Id.safeParse(subjectIdRaw);
  if (!subjectId.success) return { ok: false, error: "Unknown subject." };
  const text = z.string().max(MAX_FILE).safeParse(fileText);
  if (!text.success) return { ok: false, error: "The file is too big (1 MB at most)." };
  let json: unknown;
  try {
    json = JSON.parse(text.data);
  } catch {
    return { ok: false, error: "That file isn't valid JSON." };
  }
  const parsed = ProblemFile.safeParse(json);
  if (!parsed.success) {
    const issue = parsed.error.issues[0];
    return {
      ok: false,
      error: `The file doesn't match the format${issue ? ` (${issue.path.join(".")}: ${issue.message})` : ""}. Nothing was imported.`,
    };
  }
  try {
    const { session, teacher, subject } = await guard(subjectId.data);
    const file = parsed.data;
    if (file.subject.toUpperCase() !== subject.code.toUpperCase()) {
      return { ok: false, error: `The file is for ${file.subject}, but you're importing into ${subject.code}. Nothing was imported.` };
    }
    const tooHigh = file.problems.find((p) => p.labNumber > subject.labCount);
    if (tooHigh)
      return {
        ok: false,
        error: `Lab ${tooHigh.labNumber} doesn't exist (${subject.code} has ${subject.labCount} labs). Nothing was imported.`,
      };
    const labs = file.problems.map((p) => p.labNumber);
    if (new Set(labs).size !== labs.length) return { ok: false, error: "The file has the same lab number twice. Nothing was imported." };

    // all or nothing
    await db.$transaction(async (tx) => {
      for (const p of file.problems) await writeProblem(tx, subject.id, teacher.id, p);
      await tx.auditEvent.create({
        data: {
          actorUserId: session.userId,
          action: "PROBLEM_IMPORT",
          targetType: "Subject",
          targetId: subject.id,
          reason: `Labs ${labs.join(", ")}`,
        },
      });
    });
    revalidatePath(`/teacher/${subject.code.toLowerCase()}/problems`);
    return { ok: true, message: `Imported ${labs.length} ${labs.length === 1 ? "problem" : "problems"} (labs ${labs.join(", ")}).` };
  } catch (e) {
    return failure(e);
  }
}

/* ───────────── check the tests with a model answer ───────────── */

const CheckInput = z
  .object({
    code: z
      .string()
      .min(1)
      .max(64 * 1024),
    timeLimitMs: z.number().int().min(500).max(10_000),
    tests: z
      .array(z.object({ input: z.string().max(64 * 1024), expected: z.string().max(64 * 1024) }))
      .min(1)
      .max(30),
  })
  .strict();

export type CheckRow = { verdict: string; passed: boolean; output: string };
export type CheckResult = { ok: true; compiled: boolean; compileLog: string; rows: CheckRow[] } | { ok: false; error: string };

/**
 * Run the teacher's own solution against the tests in the form (saved or not), so a
 * typo in an expected output is caught before students lose marks to it.
 * Same sandbox and limits as students' code.
 */
export async function checkWithSolution(subjectIdRaw: unknown, raw: unknown): Promise<CheckResult> {
  const subjectId = Id.safeParse(subjectIdRaw);
  const parsed = CheckInput.safeParse(raw);
  if (!subjectId.success || !parsed.success) return { ok: false, error: "Add a solution and at least one test first." };
  try {
    await guard(subjectId.data);
  } catch (e) {
    const f = failure(e);
    return f.ok ? { ok: false, error: "Not allowed." } : f;
  }
  const { code, timeLimitMs, tests } = parsed.data;
  const out = await runC(
    code,
    tests.map((t) => t.input),
    timeLimitMs,
  );
  if ("error" in out) return { ok: false, error: "The code runner isn't available right now. Try again in a minute." };
  if (!out.compiled) return { ok: true, compiled: false, compileLog: out.compileLog, rows: [] };
  const byName = new Map(out.tests.map((t) => [t.name, t]));
  return {
    ok: true,
    compiled: true,
    compileLog: out.compileLog,
    rows: tests.map((t, i) => {
      const r = byName.get(String(i).padStart(3, "0"));
      const g = r ? gradeTest(r, t.expected, DEFAULT_RUBRIC) : { mistake: "CRASH" as const, credit: 0 };
      return { verdict: mistakeText(g), passed: g.mistake === "NONE", output: r?.stdout ?? "" };
    }),
  };
}

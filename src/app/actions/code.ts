"use server";
/**
 * The student's C program: Run (practice) and Submit (graded).
 *
 * Like every server action, these are public HTTP endpoints, so:
 *   - who is acting comes from the session cookie, never the request
 *   - inputs are size-limited and shape-checked with zod
 *   - every database read for the student goes through the student role, so
 *     row-level security only shows their own entry, published problems and
 *     VISIBLE example tests
 *   - hidden tests are read with the app role, only here, and never leave the
 *     server: the reply says which tests passed, not what they contain
 *   - rate limits per student, plus one Submit at a time per student
 */
import { z } from "zod";
import { asStudent, db } from "@/lib/db";
import { gradingTests, MAX_ATTEMPTS } from "@/lib/problems";
import { isLive } from "@/lib/qr-token";
import { hit, RULES } from "@/lib/rate-limit";
import {
  gradeTest,
  type Mistake,
  mistakeText,
  type RawRun,
  type Rubric,
  rubricScore,
  runVerdict,
  type TestGrade,
  type TestVerdict,
  VERDICT_TEXT,
  warningCount,
} from "@/lib/runner/judge";
import { LIMITS, runC } from "@/lib/runner/podman";
import { getSession } from "@/lib/session";
import { Id } from "@/lib/validation";

const Code = z
  .string()
  .refine((s) => Buffer.byteLength(s, "utf8") <= LIMITS.codeBytes, "Your program is too long (64 KB at most)")
  .refine((s) => s.trim().length > 0, "Write some code first");

const RunInput = z
  .object({
    subjectId: Id,
    labNumber: z.number().int().min(1).max(50),
    code: Code,
    /** run once with this input instead of the examples */
    customInput: z
      .string()
      .refine((s) => Buffer.byteLength(s, "utf8") <= LIMITS.inputBytes, "That input is too long")
      .optional(),
  })
  .strict();

const SubmitInput = z.object({ subjectId: Id, labNumber: z.number().int().min(1).max(50), code: Code }).strict();

export type TestRow = {
  label: string;
  verdict: TestVerdict;
  mistake: Mistake;
  text: string;
  input?: string;
  expected?: string;
  output?: string;
};
export type RunOutcome =
  | { ok: true; compiled: boolean; compileLog: string; verdict: string; rows: TestRow[] }
  | { ok: false; error: string };
export type SubmitOutcome =
  | {
      ok: true;
      compiled: boolean;
      compileLog: string;
      verdict: string;
      passed: number;
      total: number;
      score: number;
      best: number;
      /** a teacher set the mark by hand, so this Submit didn't change it */
      teacherSet: boolean;
      warnings: number;
      warningPenalty: number;
      attemptsLeft: number;
      rows: TestRow[];
    }
  | { ok: false; error: string };

const UNAVAILABLE = "The code runner isn't available right now. Try again in a minute, or tell your teacher.";
const BUSY = "Lots of people are running code right now. Wait a few seconds and press it again.";

/** Everything the student may see about one lab's problem, read as the student (RLS). */
async function studentLab(userId: string, subjectId: string, labNumber: number) {
  return asStudent(userId, async (tx) => {
    const student = await tx.student.findUnique({ where: { userId }, include: { batch: { include: { section: true } } } });
    if (!student) return null;
    const subject = await tx.subject.findUnique({ where: { id: subjectId } });
    if (!subject || subject.year !== student.batch.section.year) return null;
    // RLS: only a PUBLISHED problem comes back, with only its VISIBLE tests
    const problem = await tx.labProblem.findUnique({
      where: { subjectId_labNumber: { subjectId, labNumber } },
      include: { tests: { orderBy: { position: "asc" } } },
    });
    if (!problem) return null;
    const lab = await tx.labSession.findUnique({
      where: { subjectId_batchId_labNumber: { subjectId, batchId: student.batchId, labNumber } },
    });
    const entry = lab
      ? await tx.labEntry.findUnique({ where: { sessionId_studentId: { sessionId: lab.id, studentId: student.id } } })
      : null;
    const attempts = entry ? await tx.codeSubmission.count({ where: { entryId: entry.id, problemId: problem.id } }) : 0;
    return { student, subject, problem, lab, entry, attempts };
  });
}

/** Grade raw sandbox output against expected answers. A test with no result counts as a crash, never as skipped. */
function judge(raw: RawRun, expected: string[], rubric: Rubric): (TestGrade & { output: string })[] {
  const byName = new Map(raw.tests.map((t) => [t.name, t]));
  return expected.map((exp, i) => {
    const t = byName.get(String(i).padStart(3, "0"));
    const g: TestGrade = t ? gradeTest(t, exp, rubric) : { verdict: "RUNTIME_ERROR", mistake: "CRASH", credit: 0 };
    return { ...g, output: t?.stdout ?? "" };
  });
}

/* ───────────────────────────── Run ───────────────────────────── */

export async function runCode(raw: unknown): Promise<RunOutcome> {
  const session = await getSession();
  if (session?.role !== "STUDENT") return { ok: false, error: "Sign in as a student to run code." };
  const parsed = RunInput.safeParse(raw);
  if (!parsed.success) return { ok: false, error: parsed.error.issues[0]?.message ?? "That request doesn't look right." };
  const { subjectId, labNumber, code, customInput } = parsed.data;
  if (!hit(`code-run:${session.userId}`, RULES.codeRun).ok) {
    return { ok: false, error: "You've pressed Run a lot in the last few minutes. Wait a little, then try again." };
  }

  const ctx = await studentLab(session.userId, subjectId, labNumber);
  if (!ctx) return { ok: false, error: "This lab has no program to write yet." };

  const custom = customInput !== undefined;
  const examples = ctx.problem.tests; // visible ones only (RLS)
  const inputs = custom ? [customInput] : examples.map((t) => t.input);
  if (!inputs.length) return { ok: false, error: "This problem has no examples. Use “Run with my input” instead." };

  const out = await runC(code, inputs, ctx.problem.timeLimitMs);
  if ("error" in out) return { ok: false, error: out.error === "busy" ? BUSY : UNAVAILABLE };
  if (!out.compiled) return { ok: true, compiled: false, compileLog: out.compileLog, verdict: VERDICT_TEXT.COMPILE_ERROR, rows: [] };

  if (custom) {
    const t = out.tests[0];
    const verdict: TestVerdict = !t ? "RUNTIME_ERROR" : t.exitCode === 124 ? "TIME_LIMIT" : t.exitCode >= 128 ? "RUNTIME_ERROR" : "PASSED";
    const mistake: Mistake = verdict === "TIME_LIMIT" ? "TIME" : verdict === "RUNTIME_ERROR" ? "CRASH" : "NONE";
    return {
      ok: true,
      compiled: true,
      compileLog: out.compileLog,
      verdict: verdict === "PASSED" ? "Ran" : VERDICT_TEXT[verdict],
      rows: [
        {
          label: "Your input",
          verdict,
          mistake,
          text: verdict === "PASSED" ? "Ran" : VERDICT_TEXT[verdict],
          input: customInput,
          output: t?.stdout ?? "",
        },
      ],
    };
  }
  // examples are graded with the same rubric as Submit, so students learn how their mistakes would cost
  const judged = judge(
    out,
    examples.map((t) => t.expected),
    ctx.problem,
  );
  return {
    ok: true,
    compiled: true,
    compileLog: out.compileLog,
    verdict:
      VERDICT_TEXT[
        runVerdict(
          true,
          judged.map((j) => j.verdict),
        )
      ],
    rows: judged.map((j, i) => ({
      label: `Example ${i + 1}`,
      verdict: j.verdict,
      mistake: j.mistake,
      text: mistakeText(j),
      input: examples[i]?.input ?? "",
      expected: examples[i]?.expected ?? "",
      output: j.output,
    })),
  };
}

/* ───────────────────────────── Submit ───────────────────────────── */

const submitting = new Set<string>(); // one graded run at a time per student

export async function submitCode(raw: unknown): Promise<SubmitOutcome> {
  const session = await getSession();
  if (session?.role !== "STUDENT") return { ok: false, error: "Sign in as a student to submit." };
  const parsed = SubmitInput.safeParse(raw);
  if (!parsed.success) return { ok: false, error: parsed.error.issues[0]?.message ?? "That request doesn't look right." };
  const { subjectId, labNumber, code } = parsed.data;
  if (!hit(`code-submit:${session.userId}`, RULES.codeSubmit).ok) {
    return { ok: false, error: "Too many submits in a short time. Wait a few minutes." };
  }
  if (submitting.has(session.userId)) return { ok: false, error: "Your last submit is still being checked." };
  submitting.add(session.userId);
  try {
    const ctx = await studentLab(session.userId, subjectId, labNumber);
    if (!ctx) return { ok: false, error: "This lab has no program to write yet." };
    const { lab, entry, problem, subject } = ctx;
    if (!lab || !isLive(lab))
      return { ok: false, error: `You can submit only while Lab ${labNumber} is open. Run still works for practice.` };
    if (lab.lockedAt) return { ok: false, error: `Lab ${labNumber}'s marks are locked.` };
    if (!entry?.present) return { ok: false, error: `Check in to Lab ${labNumber} first (scan the QR code on the lab screen).` };
    if (ctx.attempts >= MAX_ATTEMPTS) return { ok: false, error: `You've used all ${MAX_ATTEMPTS} submits for this lab.` };

    // Hidden tests: app role, read here only, never sent to the browser.
    const all = await db.problemTest.findMany({ where: { problemId: problem.id }, orderBy: { position: "asc" } });
    const tests = gradingTests(all);
    const out = await runC(
      code,
      tests.map((t) => t.input),
      problem.timeLimitMs,
    );
    if ("error" in out) return { ok: false, error: out.error === "busy" ? BUSY : UNAVAILABLE }; // not counted as an attempt
    // A program that doesn't compile isn't counted either: Run shows compiler errors for free,
    // so this is almost always a slip, and losing one of three attempts to it would be harsh.
    if (!out.compiled) {
      return {
        ok: true,
        compiled: false,
        compileLog: out.compileLog,
        verdict: `${VERDICT_TEXT.COMPILE_ERROR}. This didn't use an attempt.`,
        passed: 0,
        total: tests.length,
        score: 0,
        best: entry.codeMark ?? 0,
        teacherSet: entry.codeMarkByTeacher,
        warnings: 0,
        warningPenalty: problem.warningPenalty,
        attemptsLeft: MAX_ATTEMPTS - ctx.attempts,
        rows: [],
      };
    }

    const judged = judge(
      out,
      tests.map((t) => t.expected),
      problem,
    );
    const passed = judged.filter((j) => j.verdict === "PASSED").length;
    const total = tests.length;
    const verdict = runVerdict(
      true,
      judged.map((j) => j.verdict),
    );
    const warnings = warningCount(out.compileLog);
    const score = rubricScore(
      judged.map((j) => j.credit),
      tests.map((t) => t.weight),
      warnings,
      problem,
      subject.maxMark,
    );
    let saved: { codeMark: number | null; codeMarkByTeacher: boolean };
    try {
      saved = await asStudent(session.userId, async (tx) => {
        // attemptNo is unique per entry+problem: a second Submit racing this one fails here instead of becoming attempt 6
        await tx.codeSubmission.create({
          data: {
            entryId: entry.id,
            problemId: problem.id,
            attemptNo: ctx.attempts + 1,
            code,
            verdict,
            passed,
            total,
            score,
            warnings,
            // the teacher's review needs to see what went wrong in each test (no test contents: those are on the problem)
            results: judged.map((j, i) => ({
              mistake: j.mistake,
              credit: j.credit,
              weight: tests[i]?.weight ?? 1,
              ...(j.linesTotal ? { linesRight: j.linesRight, linesTotal: j.linesTotal } : {}),
              // what the program printed, so the teacher can judge the mistake; never sent back to the student
              output: j.output.slice(0, 2000),
            })),
            compileLog: out.compileLog.slice(0, 8000) || null,
          },
        });
        // Best Submit counts. A mark the teacher set by hand stands, even one set while this program was
        // running, so the check is part of the UPDATE itself.
        await tx.labEntry.updateMany({
          where: { id: entry.id, codeMarkByTeacher: false, OR: [{ codeMark: null }, { codeMark: { lt: score } }] },
          data: { codeMark: score },
        });
        return tx.labEntry.findUniqueOrThrow({ where: { id: entry.id }, select: { codeMark: true, codeMarkByTeacher: true } });
      });
    } catch (e) {
      if ((e as { code?: string }).code === "P2002") return { ok: false, error: "That attempt was already counted. Refresh the page." };
      throw e;
    }

    return {
      ok: true,
      compiled: out.compiled,
      compileLog: out.compileLog,
      verdict: VERDICT_TEXT[verdict],
      passed,
      total,
      score,
      best: saved.codeMark ?? 0,
      teacherSet: saved.codeMarkByTeacher,
      warnings,
      warningPenalty: problem.warningPenalty,
      attemptsLeft: MAX_ATTEMPTS - ctx.attempts - 1,
      // how each hidden test went: never its input or expected output
      rows: judged.map((j, i) => ({ label: `Test ${i + 1}`, verdict: j.verdict, mistake: j.mistake, text: mistakeText(j) })),
    };
  } finally {
    submitting.delete(session.userId);
  }
}

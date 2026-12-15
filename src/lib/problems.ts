/**
 * C lab problems: the shapes teachers may save or import, with hard size limits.
 * Shared by the teacher editor, the file import and the tests (no database here).
 */
import { z } from "zod";
import { DEFAULT_RUBRIC } from "@/lib/runner/judge";

/** Graded Submits per student per lab; the best one counts. The database enforces the same number (prisma/sql/audit.sql). */
export const MAX_ATTEMPTS = 3;
export const MAX_TESTS = 30;

const text = (max: number) => z.string().max(max, `Keep it under ${max.toLocaleString("en-IN")} characters`);

export const TestCaseInput = z.object({
  input: text(64 * 1024).default(""),
  expected: text(64 * 1024).refine((s) => s.trim().length > 0, "Expected output can't be empty"),
  visible: z.boolean().default(false),
  /** how much this test counts: weight 3 = three times a weight-1 test */
  weight: z.number().int().min(1).max(10).default(1),
});

export const ProblemInput = z
  .object({
    labNumber: z.number().int().min(1).max(50),
    title: z.string().trim().min(3, "Give it a title").max(120),
    statement: z.string().trim().min(10, "Describe the problem").max(20_000),
    starterCode: text(64 * 1024).default(""),
    timeLimitMs: z.number().int().min(500).max(10_000).default(2000),
    // the marking rubric, in percent (src/lib/runner/judge.ts); same ranges as the database CHECKs
    formatCredit: z.number().int().min(0).max(100).default(DEFAULT_RUBRIC.formatCredit),
    partialCredit: z.number().int().min(0).max(100).default(DEFAULT_RUBRIC.partialCredit),
    warningPenalty: z.number().int().min(0).max(50).default(DEFAULT_RUBRIC.warningPenalty),
    published: z.boolean().default(false),
    tests: z.array(TestCaseInput).min(1, "Add at least one test").max(MAX_TESTS, `At most ${MAX_TESTS} tests`),
  })
  .refine((p) => !p.published || p.tests.some((t) => !t.visible), {
    message: "Add at least one hidden test before publishing: hidden tests decide the mark",
    path: ["tests"],
  });
export type ProblemInput = z.infer<typeof ProblemInput>;

/**
 * The import file: one subject, its problems by lab number.
 *   { "subject": "BCS103", "problems": [ { "labNumber": 8, "title": ..., "tests": [...] } ] }
 * Unknown keys are refused (.strict), so a typo isn't silently ignored.
 */
export const ProblemFile = z
  .object({
    subject: z.string().trim().min(1).max(20),
    problems: z.array(ProblemInput).min(1).max(50),
  })
  .strict();
export type ProblemFile = z.infer<typeof ProblemFile>;

/** Hidden tests decide the mark; a problem with none (only possible as a draft) grades on all of them. */
export function gradingTests<T extends { visible: boolean }>(tests: T[]): T[] {
  const hidden = tests.filter((t) => !t.visible);
  return hidden.length ? hidden : tests;
}

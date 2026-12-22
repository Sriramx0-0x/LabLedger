/**
 * Judging, with no I/O: read what the sandbox printed (runner/run.sh), compare each
 * program's output with the expected output, judge how serious each mistake is,
 * and turn that into a mark (the rubric below).
 * Kept free of containers so it can be unit-tested (tests/unit/judge.test.ts).
 */

export type TestVerdict = "PASSED" | "WRONG" | "TIME_LIMIT" | "RUNTIME_ERROR";
export type RunVerdict = "PASSED" | "FAILED" | "COMPILE_ERROR" | "TIME_LIMIT" | "RUNTIME_ERROR";

export type RawTest = { name: string; exitCode: number; stdout: string; stderr: string };
export type RawRun = { compiled: boolean; compileLog: string; tests: RawTest[] };

const b64 = (s: string | undefined) => (s ? Buffer.from(s, "base64").toString("utf8") : "");

/**
 * Parse the sandbox's lines. Payloads are base64, so nothing a student's program
 * prints can pass for a result line. Anything that doesn't match is ignored.
 * Only the FIRST compile line counts: it is written before any student code has run.
 */
export function parseRunnerOutput(text: string): RawRun | null {
  let compiled: boolean | null = null;
  let compileLog = "";
  const tests: RawTest[] = [];
  for (const line of text.split("\n")) {
    const parts = line.split(" ");
    if (compiled == null && parts[0] === "COMPILE" && (parts[1] === "ok" || parts[1] === "fail")) {
      compiled = parts[1] === "ok";
      compileLog = b64(parts[2]);
    } else if (parts[0] === "TEST" && parts.length >= 3 && /^\d{3}$/.test(parts[1] ?? "") && /^\d{1,3}$/.test(parts[2] ?? "")) {
      tests.push({ name: parts[1] as string, exitCode: Number(parts[2]), stdout: b64(parts[3]), stderr: b64(parts[4]) });
    }
  }
  return compiled == null ? null : { compiled, compileLog, tests };
}

/**
 * Same output? Lenient where students can't see a difference: line endings (\r\n),
 * spaces at the end of a line, and blank lines at the very end. Everything else
 * (spelling, spacing inside a line, number format) must match.
 */
export function sameOutput(actual: string, expected: string): boolean {
  const norm = (s: string) =>
    s
      .replace(/\r\n?/g, "\n")
      .split("\n")
      .map((l) => l.replace(/[ \t]+$/, ""))
      .join("\n")
      .replace(/\n+$/, "");
  return norm(actual) === norm(expected);
}

/** One test's verdict from the program's exit code and output. 124 = GNU timeout fired. */
export function testVerdict(t: RawTest, expected: string): TestVerdict {
  if (t.exitCode === 124) return "TIME_LIMIT";
  // 128+n = killed by signal n (139 segfault, 136 divide by zero, 137 killed: memory or time).
  // A non-zero return from main() is NOT an error: plenty of correct student programs return 1.
  if (t.exitCode >= 128) return "RUNTIME_ERROR";
  return sameOutput(t.stdout, expected) ? "PASSED" : "WRONG";
}

/** Overall verdict: the first kind of failure that matters most. */
export function runVerdict(compiled: boolean, verdicts: TestVerdict[]): RunVerdict {
  if (!compiled) return "COMPILE_ERROR";
  if (verdicts.length && verdicts.every((v) => v === "PASSED")) return "PASSED";
  if (verdicts.includes("TIME_LIMIT")) return "TIME_LIMIT";
  if (verdicts.includes("RUNTIME_ERROR")) return "RUNTIME_ERROR";
  return "FAILED";
}

/* ───────────── the marking rubric: how bad was the mistake? ───────────── */

/**
 * What kind of mistake a test showed, from least to most serious:
 *   NONE     output matches
 *   FORMAT   the answer is right, the presentation isn't: spacing, capitals, a missing
 *            or extra label, an "Enter a number:" prompt, 3.140000 for 3.14
 *   PARTIAL  some of the expected lines are right (only for outputs of 2+ lines)
 *   WRONG    the answer is wrong
 *   CRASH    the program crashed (segfault, divide by zero, out of memory)
 *   TIME     it ran past the time limit (usually an endless loop)
 */
export type Mistake = "NONE" | "FORMAT" | "PARTIAL" | "WRONG" | "CRASH" | "TIME";

/** Set per problem by the teacher. All in percent. */
export type Rubric = {
  /** share of a test's marks kept when only the formatting is off */
  formatCredit: number;
  /** share kept when EVERY expected line is right; fewer lines right keeps proportionally less */
  partialCredit: number;
  /** taken off the whole mark when gcc printed warnings (unused variables, missing return, ...) */
  warningPenalty: number;
};
export const DEFAULT_RUBRIC: Rubric = { formatCredit: 75, partialCredit: 50, warningPenalty: 10 };

export type TestGrade = {
  verdict: TestVerdict;
  mistake: Mistake;
  /** 0..1: share of this test's marks kept */
  credit: number;
  linesRight?: number;
  linesTotal?: number;
};

const NUM = /^-?\d+(?:\.\d+)?$/;
/** Words and numbers, lower-case; punctuation and spacing dropped. */
const tokens = (s: string) => s.toLowerCase().match(/-?\d+(?:\.\d+)?|[a-z]+/g) ?? [];
/** Numbers compare by value (3.14 = 3.140000, 05 = 5); words compare as text. */
const sameToken = (a: string, b: string) => (NUM.test(a) && NUM.test(b) ? Number(a) === Number(b) : a === b);
const sameTokens = (a: string[], b: string[]) => a.length === b.length && a.every((x, i) => sameToken(x, b[i] as string));
const lines = (s: string) =>
  s
    .replace(/\r\n?/g, "\n")
    .split("\n")
    .map((l) => l.trim())
    .filter(Boolean);

/**
 * Right answer, wrong presentation? True when the words and numbers match ignoring
 * spacing, capitals and punctuation, OR when the numbers all match and the words
 * differ only by being added (a prompt) or left out (a label), never swapped:
 * "YES 3" for "NO 3" has a word missing AND a word added, so it is a wrong answer.
 */
export function formatOnly(actual: string, expected: string): boolean {
  const a = tokens(actual);
  const e = tokens(expected);
  if (sameTokens(a, e)) return a.length > 0;
  const aNums = a.filter((x) => NUM.test(x));
  const eNums = e.filter((x) => NUM.test(x));
  if (!eNums.length || !sameTokens(aNums, eNums)) return false;
  const aWords = new Set(a.filter((x) => !NUM.test(x)));
  const eWords = new Set(e.filter((x) => !NUM.test(x)));
  const added = [...aWords].some((w) => !eWords.has(w));
  const missing = [...eWords].some((w) => !aWords.has(w));
  return !(added && missing);
}

/** How many expected lines appear in the output, in order (extra lines in between are allowed). */
export function linesInOrder(actual: string, expected: string): { right: number; total: number } {
  const want = lines(expected);
  const got = lines(actual).map(tokens);
  let at = 0;
  let right = 0;
  for (const w of want) {
    const wt = tokens(w);
    const found = got.findIndex((g, i) => i >= at && sameTokens(g, wt));
    if (found >= 0) {
      right++;
      at = found + 1;
    }
  }
  return { right, total: want.length };
}

/** Grade one test: what went wrong, and how much of the test's marks that keeps. */
export function gradeTest(t: RawTest, expected: string, rubric: Rubric): TestGrade {
  const verdict = testVerdict(t, expected);
  if (verdict === "PASSED") return { verdict, mistake: "NONE", credit: 1 };
  if (verdict === "TIME_LIMIT") return { verdict, mistake: "TIME", credit: 0 };
  if (verdict === "RUNTIME_ERROR") return { verdict, mistake: "CRASH", credit: 0 };
  if (formatOnly(t.stdout, expected)) return { verdict, mistake: "FORMAT", credit: rubric.formatCredit / 100 };
  const { right, total } = linesInOrder(t.stdout, expected);
  if (total >= 2 && right === total)
    return { verdict, mistake: "FORMAT", credit: rubric.formatCredit / 100, linesRight: right, linesTotal: total };
  if (total >= 2 && right > 0)
    return { verdict, mistake: "PARTIAL", credit: (rubric.partialCredit / 100) * (right / total), linesRight: right, linesTotal: total };
  return { verdict, mistake: "WRONG", credit: 0 };
}

/** How many warnings gcc printed (-Wall -Wextra). */
export const warningCount = (compileLog: string) => (compileLog.match(/warning:/g) ?? []).length;

/**
 * The mark for a Submit, to one decimal place:
 *   maxMark x (sum of weight x credit) / (sum of weights), less warningPenalty % if gcc warned.
 * A weight of 3 makes a test count three times as much as a weight-1 test.
 */
export function rubricScore(credits: number[], weights: number[], warnings: number, rubric: Rubric, maxMark: number): number {
  const total = weights.reduce((a, w) => a + w, 0);
  if (total <= 0 || credits.length !== weights.length) return 0;
  const share = credits.reduce((a, c, i) => a + c * (weights[i] as number), 0) / total;
  const afterWarnings = warnings > 0 ? share * (1 - rubric.warningPenalty / 100) : share;
  return Math.round(afterWarnings * maxMark * 10) / 10;
}

/** A test's result in plain words, e.g. "Partly right: 2 of 3 lines (keeps 33%)". */
export function mistakeText(g: Pick<TestGrade, "mistake" | "credit" | "linesRight" | "linesTotal">): string {
  const keeps = `keeps ${Math.round(g.credit * 100)}%`;
  switch (g.mistake) {
    case "NONE":
      return "Passed";
    case "FORMAT":
      return `Right answer, formatting differs (${keeps})`;
    case "PARTIAL":
      return `Partly right: ${g.linesRight} of ${g.linesTotal} lines (${keeps})`;
    case "WRONG":
      return "Wrong answer";
    case "CRASH":
      return "Crashed while running";
    case "TIME":
      return "Took too long";
  }
}

/** What a student is told, in plain words. */
export const VERDICT_TEXT: Record<RunVerdict | TestVerdict, string> = {
  PASSED: "Passed",
  FAILED: "Some answers were wrong",
  WRONG: "Wrong answer",
  COMPILE_ERROR: "Didn't compile",
  TIME_LIMIT: "Took too long",
  RUNTIME_ERROR: "Crashed while running",
};

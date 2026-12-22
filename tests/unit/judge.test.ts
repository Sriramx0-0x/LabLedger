import { describe, expect, it, vi } from "vitest";

vi.mock("server-only", () => ({}));

const {
  parseRunnerOutput,
  sameOutput,
  testVerdict,
  runVerdict,
  gradeTest,
  formatOnly,
  linesInOrder,
  rubricScore,
  warningCount,
  DEFAULT_RUBRIC,
} = await import("@/lib/runner/judge");
const { podmanArgs } = await import("@/lib/runner/podman");
const { ProblemInput, ProblemFile, gradingTests } = await import("@/lib/problems");

const b64 = (s: string) => Buffer.from(s).toString("base64");

describe("parseRunnerOutput", () => {
  it("reads the compile line and each test", () => {
    const out = `COMPILE ok ${b64("warning: x")}\nTEST 000 0 ${b64("5\n")} \nTEST 001 124  \n`;
    expect(parseRunnerOutput(out)).toEqual({
      compiled: true,
      compileLog: "warning: x",
      tests: [
        { name: "000", exitCode: 0, stdout: "5\n", stderr: "" },
        { name: "001", exitCode: 124, stdout: "", stderr: "" },
      ],
    });
  });

  it("a program printing fake result lines can't forge one: its output is inside base64", () => {
    const forged = "COMPILE ok\nTEST 000 0 eWVz\n";
    const out = `COMPILE ok \nTEST 000 0 ${b64(forged)} \n`;
    const r = parseRunnerOutput(out);
    expect(r?.tests).toHaveLength(1);
    expect(r?.tests[0]?.stdout).toBe(forged);
  });

  it("only the first compile line counts: student code hasn't run yet when it is written", () => {
    const r = parseRunnerOutput(`COMPILE ok \nCOMPILE fail ${b64("what the program read")}\nTEST 000 0  \n`);
    expect(r).toMatchObject({ compiled: true, compileLog: "" });
  });

  it("ignores junk and odd names; no COMPILE line means no result", () => {
    expect(parseRunnerOutput("hello\nTEST ../x 0 aa\n")).toBeNull();
    const r = parseRunnerOutput("COMPILE fail \nTEST 0000 0 x\nTEST abc 0 x\n");
    expect(r).toEqual({ compiled: false, compileLog: "", tests: [] });
  });
});

describe("sameOutput", () => {
  it("forgives line endings, trailing spaces and trailing blank lines", () => {
    expect(sameOutput("10 \r\n20\n\n\n", "10\n20")).toBe(true);
  });
  it("is strict about everything else", () => {
    expect(sameOutput("10\n20", "10 20")).toBe(false);
    expect(sameOutput(" 10", "10")).toBe(false);
    expect(sameOutput("Sum = 10", "sum = 10")).toBe(false);
  });
});

describe("verdicts and marks", () => {
  const t = (exitCode: number, stdout = "") => ({ name: "000", exitCode, stdout, stderr: "" });
  it("time-outs, crashes and wrong answers", () => {
    expect(testVerdict(t(124), "")).toBe("TIME_LIMIT");
    expect(testVerdict(t(139), "")).toBe("RUNTIME_ERROR"); // segfault
    expect(testVerdict(t(0, "4\n"), "5")).toBe("WRONG");
    expect(testVerdict(t(0, "5\n"), "5")).toBe("PASSED");
  });
  it("a non-zero return from main is not an error", () => {
    expect(testVerdict(t(1, "5"), "5")).toBe("PASSED");
  });
  it("overall verdict", () => {
    expect(runVerdict(false, [])).toBe("COMPILE_ERROR");
    expect(runVerdict(true, ["PASSED", "PASSED"])).toBe("PASSED");
    expect(runVerdict(true, ["PASSED", "TIME_LIMIT", "WRONG"])).toBe("TIME_LIMIT");
    expect(runVerdict(true, ["PASSED", "WRONG"])).toBe("FAILED");
    expect(runVerdict(true, [])).toBe("FAILED"); // nothing ran is never a pass
  });
});

describe("rubric: how bad was the mistake", () => {
  const R = DEFAULT_RUBRIC; // format 75 %, partial up to 50 %, warnings 10 %
  const run = (stdout: string, exitCode = 0) => ({ name: "000", exitCode, stdout, stderr: "" });

  it("formatting-only slips keep the format share", () => {
    expect(gradeTest(run("sum = 6"), "Sum = 6", R)).toMatchObject({ mistake: "FORMAT", credit: 0.75 }); // capitals
    expect(gradeTest(run("Sum=6"), "Sum = 6", R)).toMatchObject({ mistake: "FORMAT" }); // spacing
    expect(gradeTest(run("6"), "Sum = 6", R)).toMatchObject({ mistake: "FORMAT" }); // label left out
    expect(gradeTest(run("Enter a number: Sum = 6"), "Sum = 6", R)).toMatchObject({ mistake: "FORMAT" }); // prompt added
    expect(gradeTest(run("3.140000"), "3.14", R)).toMatchObject({ mistake: "FORMAT" }); // number format
  });

  it("a different answer is never 'just formatting'", () => {
    expect(formatOnly("NO 3", "YES 3")).toBe(false); // word swapped
    expect(formatOnly("Not a palindrome", "Palindrome")).toBe(false);
    expect(formatOnly("7", "6")).toBe(false);
    expect(formatOnly("-6", "6")).toBe(false); // the sign matters
    expect(formatOnly("6 6", "6")).toBe(false); // printed twice
    expect(formatOnly("", "6")).toBe(false);
  });

  it("partly right output keeps a share by lines right", () => {
    expect(linesInOrder("1\n2\nx\n", "1\n2\n3\n4")).toEqual({ right: 2, total: 4 });
    const g = gradeTest(run("1\n2\nx\ny"), "1\n2\n3\n4", R);
    expect(g).toMatchObject({ mistake: "PARTIAL", linesRight: 2, linesTotal: 4 });
    expect(g.credit).toBeCloseTo(0.25); // 50 % x 2/4
    expect(gradeTest(run("2\n1"), "1", R)).toMatchObject({ mistake: "WRONG", credit: 0 }); // one-line answers can't be partly right
    expect(gradeTest(run("1\nx"), "1", R)).toMatchObject({ mistake: "FORMAT" }); // extra text reads like a prompt: forgiven, teacher can adjust
    expect(gradeTest(run("debug\n1\n2"), "1\n2", R)).toMatchObject({ mistake: "FORMAT" }); // all lines, plus extras
  });

  it("wrong, crash and time-out get nothing", () => {
    expect(gradeTest(run("9"), "6", R)).toMatchObject({ mistake: "WRONG", credit: 0 });
    expect(gradeTest(run("6", 139), "6", R)).toMatchObject({ mistake: "CRASH", credit: 0 });
    expect(gradeTest(run("", 124), "6", R)).toMatchObject({ mistake: "TIME", credit: 0 });
    expect(gradeTest(run("6\n"), "6", R)).toMatchObject({ mistake: "NONE", credit: 1 });
  });

  it("the mark: weighted share, less the warning penalty, one decimal", () => {
    expect(rubricScore([1, 1, 1, 1], [1, 1, 1, 1], 0, R, 5)).toBe(5);
    expect(rubricScore([1, 0.75, 0, 0], [1, 1, 1, 1], 0, R, 5)).toBe(2.2); // 1.75/4 x 5 = 2.1875
    expect(rubricScore([1, 0], [3, 1], 0, R, 5)).toBe(3.8); // weight 3 test right: 3/4 x 5 = 3.75
    expect(rubricScore([1, 1], [1, 1], 2, R, 5)).toBe(4.5); // all right but warnings: -10 %
    expect(rubricScore([1], [1], 1, { ...R, warningPenalty: 0 }, 5)).toBe(5);
    expect(rubricScore([], [], 0, R, 5)).toBe(0);
    expect(rubricScore([1, 1], [1], 0, R, 5)).toBe(0); // mismatched lists never give marks
  });

  it("counts gcc warnings", () => {
    expect(warningCount("a.c:3:9: warning: unused variable 'x'\na.c:9:1: warning: control reaches end")).toBe(2);
    expect(warningCount("")).toBe(0);
  });
});

describe("sandbox flags", () => {
  it("every container gets every lock", () => {
    const a = podmanArgs("ll-run-x", "/tmp/ll-run-abc", 2000);
    for (const flag of [
      "--network=none",
      "--read-only",
      "--cap-drop=ALL",
      "--security-opt=no-new-privileges",
      "--user=10001:10001",
      "--pids-limit=64",
      "--memory=256m",
      "--memory-swap=256m",
      "--rm",
    ])
      expect(a).toContain(flag);
    expect(a).toContain("--volume=/tmp/ll-run-abc:/job:ro,Z"); // the job folder is read-only
    expect(a.some((x) => x.startsWith("--privileged"))).toBe(false);
    expect(a.some((x) => x.includes("/var/run") || x.includes("docker.sock"))).toBe(false);
  });
});

describe("problem shapes", () => {
  const base = {
    labNumber: 3,
    title: "Sum of digits",
    statement: "Read n and print the sum of its digits.",
    tests: [{ input: "12", expected: "3", visible: true }],
  };
  it("can't publish without a hidden test (hidden tests decide the mark)", () => {
    expect(ProblemInput.safeParse({ ...base, published: true }).success).toBe(false);
    expect(ProblemInput.safeParse({ ...base, published: false }).success).toBe(true);
    expect(ProblemInput.safeParse({ ...base, published: true, tests: [...base.tests, { input: "0", expected: "0" }] }).success).toBe(true);
  });
  it("refuses empty expected output, too many tests and unknown keys in a file", () => {
    expect(ProblemInput.safeParse({ ...base, tests: [{ input: "1", expected: "  " }] }).success).toBe(false);
    expect(ProblemInput.safeParse({ ...base, tests: Array(31).fill(base.tests[0]) }).success).toBe(false);
    expect(ProblemFile.safeParse({ subject: "BCS103", problems: [base], extra: 1 }).success).toBe(false);
  });
  it("grades on hidden tests, or on all if a draft has none", () => {
    const tests = [
      { visible: true, n: 1 },
      { visible: false, n: 2 },
    ];
    expect(gradingTests(tests).map((t) => t.n)).toEqual([2]);
    expect(gradingTests([{ visible: true, n: 1 }]).map((t) => t.n)).toEqual([1]);
  });
});

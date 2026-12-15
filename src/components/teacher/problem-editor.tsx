"use client";
/**
 * A teacher writes one lab's C problem: the task, starter code, tests (examples
 * students see + hidden ones that decide the mark), and can check the tests with
 * their own model answer before publishing. Saved and checked on the server.
 */
import { Plus, Trash } from "@phosphor-icons/react";
import { useRouter } from "next/navigation";
import { useId, useState, useTransition } from "react";
import { toast } from "sonner";
import { type CheckResult, checkWithSolution, saveProblem } from "@/app/actions/problems";
import { CodeEditor } from "@/components/student/code/code-editor";
import { Button } from "@/components/ui/button";
import { DEFAULT_RUBRIC } from "@/lib/runner/judge";
import { cn } from "@/lib/utils";

type Test = { input: string; expected: string; visible: boolean; weight: number };
type Draft = {
  title: string;
  statement: string;
  starterCode: string;
  timeLimitMs: number;
  formatCredit: number;
  partialCredit: number;
  warningPenalty: number;
  published: boolean;
  tests: Test[];
};

const STARTER = "#include <stdio.h>\n\nint main(void) {\n    \n    return 0;\n}\n";

const field =
  "block w-full rounded-md border border-rule-strong bg-paper-light px-3 py-2 text-[0.9375rem] outline-none focus-visible:outline-2 focus-visible:outline-pen";
const mono = `${field} font-mono text-sm`;

export function ProblemEditor({
  subjectId,
  labNumber,
  maxMark,
  initial,
}: {
  subjectId: string;
  labNumber: number;
  maxMark: number;
  initial: Draft | null;
}) {
  const router = useRouter();
  const id = useId();
  const [d, setD] = useState<Draft>(
    initial ?? {
      title: "",
      statement: "",
      starterCode: STARTER,
      timeLimitMs: 2000,
      ...DEFAULT_RUBRIC,
      published: false,
      tests: [
        { input: "", expected: "", visible: true, weight: 1 },
        { input: "", expected: "", visible: false, weight: 1 },
      ],
    },
  );
  const [error, setError] = useState<string | null>(null);
  const [solution, setSolution] = useState(STARTER);
  const [check, setCheck] = useState<CheckResult | null>(null);
  const [pending, start] = useTransition();
  const [checking, startCheck] = useTransition();

  const set = <K extends keyof Draft>(k: K, v: Draft[K]) => setD((x) => ({ ...x, [k]: v }));
  const setTest = (i: number, patch: Partial<Test>) =>
    setD((x) => ({ ...x, tests: x.tests.map((t, j) => (j === i ? { ...t, ...patch } : t)) }));

  const save = (published: boolean) => {
    setError(null);
    start(async () => {
      const r = await saveProblem(subjectId, { ...d, published, labNumber });
      if (r.ok) {
        set("published", published);
        toast.success(r.message);
        router.refresh();
      } else setError(r.error);
    });
  };
  const runCheck = () =>
    startCheck(async () => {
      setCheck(
        await checkWithSolution(subjectId, {
          code: solution,
          timeLimitMs: d.timeLimitMs,
          tests: d.tests.map(({ input, expected }) => ({ input, expected })),
        }),
      );
    });

  const hidden = d.tests.filter((t) => !t.visible).length;

  return (
    <div className="grid gap-8 xl:grid-cols-2">
      <div className="min-w-0 space-y-6">
        <div>
          <label htmlFor={`${id}-title`} className="text-sm font-semibold">
            Title
          </label>
          <input
            id={`${id}-title`}
            value={d.title}
            onChange={(e) => set("title", e.target.value)}
            maxLength={120}
            className={cn(field, "mt-1.5")}
          />
        </div>
        <div>
          <label htmlFor={`${id}-statement`} className="text-sm font-semibold">
            The task
          </label>
          <p className="text-sm text-ink-2">
            What the program reads, what it prints, and any rules. Leave a blank line between paragraphs.
          </p>
          <textarea
            id={`${id}-statement`}
            value={d.statement}
            onChange={(e) => set("statement", e.target.value)}
            rows={8}
            className={cn(field, "mt-1.5")}
          />
        </div>
        <div>
          <p className="text-sm font-semibold">Starter code</p>
          <p className="mb-1.5 text-sm text-ink-2">What students see in the editor before they type.</p>
          <CodeEditor value={d.starterCode} onChange={(v) => set("starterCode", v)} label="Starter code" minHeight="12rem" />
        </div>
        <fieldset className="rounded-lg border border-rule bg-paper-light p-4">
          <legend className="px-1 text-lg font-bold">Marking</legend>
          <p className="text-sm text-ink-2">
            Each hidden test is judged by how serious the mistake is. A wrong answer, a crash or a time-out gets nothing for that test.
            Students see these numbers on the problem page.
          </p>
          <div className="mt-3 grid gap-4 sm:grid-cols-3">
            <Percent
              id={`${id}-fmt`}
              label="Right answer, formatting off"
              hint="spacing, capitals, missing label, extra prompt"
              value={d.formatCredit}
              max={100}
              onChange={(v) => set("formatCredit", v)}
              suffix="% of the test kept"
            />
            <Percent
              id={`${id}-part`}
              label="Partly right output"
              hint="most it can keep; scaled by lines right"
              value={d.partialCredit}
              max={100}
              onChange={(v) => set("partialCredit", v)}
              suffix="% kept at most"
            />
            <Percent
              id={`${id}-warn`}
              label="Compiler warnings"
              hint="unused variable, missing return, ..."
              value={d.warningPenalty}
              max={50}
              onChange={(v) => set("warningPenalty", v)}
              suffix="% off the mark"
            />
          </div>
        </fieldset>
        <div>
          <label htmlFor={`${id}-tl`} className="text-sm font-semibold">
            Time limit per test
          </label>
          <select
            id={`${id}-tl`}
            value={d.timeLimitMs}
            onChange={(e) => set("timeLimitMs", Number(e.target.value))}
            className={cn(field, "mt-1.5 w-auto")}
          >
            {[1000, 2000, 3000, 5000].map((ms) => (
              <option key={ms} value={ms}>
                {ms / 1000} {ms === 1000 ? "second" : "seconds"}
              </option>
            ))}
          </select>
        </div>
      </div>

      <div className="min-w-0 space-y-6">
        <section aria-labelledby={`${id}-tests`}>
          <h2 id={`${id}-tests`} className="text-xl font-bold">
            Tests
          </h2>
          <p className="text-sm text-ink-2">
            Examples are shown to students. Hidden tests decide the mark: passing all of them is {maxMark} out of {maxMark}. A test with
            weight 2 counts twice as much as one with weight 1. You have {d.tests.length - hidden}{" "}
            {d.tests.length - hidden === 1 ? "example" : "examples"} and {hidden} hidden.
          </p>
          <ol className="mt-3 space-y-3">
            {d.tests.map((t, i) => (
              <li key={i} className="rounded-lg border border-rule bg-paper-light p-3">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <p className="font-semibold">Test {i + 1}</p>
                  <div className="flex flex-wrap items-center gap-1">
                    <label className="flex min-h-9 items-center gap-2 rounded-md px-2 text-sm">
                      Weight
                      <select
                        value={t.weight}
                        onChange={(e) => setTest(i, { weight: Number(e.target.value) })}
                        className="h-9 rounded-md border border-rule-strong bg-paper-light px-2 tabular-nums outline-none focus-visible:outline-2 focus-visible:outline-pen"
                      >
                        {[1, 2, 3, 4, 5, 6, 7, 8, 9, 10].map((w) => (
                          <option key={w} value={w}>
                            {w}
                          </option>
                        ))}
                      </select>
                    </label>
                    <label className="flex min-h-9 cursor-pointer items-center gap-2 rounded-md px-2 text-sm">
                      <input
                        type="checkbox"
                        checked={t.visible}
                        onChange={(e) => setTest(i, { visible: e.target.checked })}
                        className="size-4 accent-[var(--pen-blue)]"
                      />
                      Show to students as an example
                    </label>
                    <Button
                      variant="ghost"
                      size="icon-sm"
                      aria-label={`Remove test ${i + 1}`}
                      disabled={d.tests.length <= 1}
                      onClick={() =>
                        set(
                          "tests",
                          d.tests.filter((_, j) => j !== i),
                        )
                      }
                    >
                      <Trash weight="bold" />
                    </Button>
                  </div>
                </div>
                <div className="mt-2 grid gap-3 sm:grid-cols-2">
                  <label className="block text-sm text-ink-2">
                    Input
                    <textarea
                      value={t.input}
                      onChange={(e) => setTest(i, { input: e.target.value })}
                      rows={3}
                      spellCheck={false}
                      className={cn(mono, "mt-1")}
                    />
                  </label>
                  <label className="block text-sm text-ink-2">
                    Expected output
                    <textarea
                      value={t.expected}
                      onChange={(e) => setTest(i, { expected: e.target.value })}
                      rows={3}
                      spellCheck={false}
                      className={cn(mono, "mt-1")}
                    />
                  </label>
                </div>
                {check?.ok && check.compiled && check.rows[i] && (
                  <p className={cn("mt-2 text-sm font-semibold", check.rows[i]?.passed ? "text-moss" : "text-redpen")}>
                    Model answer: {check.rows[i]?.verdict}
                    {!check.rows[i]?.passed && (
                      <span className="font-normal text-ink-2"> (it printed: {JSON.stringify(check.rows[i]?.output.slice(0, 200))})</span>
                    )}
                  </p>
                )}
              </li>
            ))}
          </ol>
          <Button
            variant="outline"
            className="mt-3"
            disabled={d.tests.length >= 30}
            onClick={() => set("tests", [...d.tests, { input: "", expected: "", visible: false, weight: 1 }])}
          >
            <Plus weight="bold" aria-hidden /> Add a test
          </Button>
        </section>

        <section aria-labelledby={`${id}-check`} className="rounded-lg border border-rule bg-paper-light p-4">
          <h2 id={`${id}-check`} className="text-lg font-bold">
            Check the tests with your own answer
          </h2>
          <p className="text-sm text-ink-2">
            Paste a correct solution and run it on every test, hidden ones too. It catches a wrong expected output before students lose
            marks to it. Nothing is saved.
          </p>
          <div className="mt-3">
            <CodeEditor value={solution} onChange={setSolution} label="Model answer" minHeight="12rem" />
          </div>
          <Button variant="outline" className="mt-3" disabled={checking} onClick={runCheck}>
            {checking ? "Running…" : "Run my answer on all tests"}
          </Button>
          {check && !check.ok && <p className="mt-2 text-sm font-semibold text-redpen">{check.error}</p>}
          {check?.ok && !check.compiled && (
            <pre className="mt-2 max-h-60 overflow-auto rounded-md bg-paper p-3 font-mono text-sm whitespace-pre-wrap text-redpen">
              {check.compileLog}
            </pre>
          )}
          {check?.ok && check.compiled && (
            <p className="mt-2 text-sm font-semibold">
              {check.rows.filter((r) => r.passed).length} of {check.rows.length} tests passed with your answer.
            </p>
          )}
        </section>

        <div className="flex flex-wrap items-center gap-3 border-t border-rule pt-5">
          <Button size="lg" disabled={pending} onClick={() => save(true)}>
            {pending ? "Saving…" : d.published ? "Save" : "Save and publish"}
          </Button>
          <Button size="lg" variant="outline" disabled={pending} onClick={() => save(false)}>
            {d.published ? "Unpublish (hide from students)" : "Save as draft"}
          </Button>
          <p className="text-sm text-ink-2">{d.published ? "Students can see this." : "Students can't see this yet."}</p>
          {error && (
            <p role="alert" className="w-full text-sm font-semibold text-redpen">
              {error}
            </p>
          )}
        </div>
      </div>
    </div>
  );
}

function Percent({
  id,
  label,
  hint,
  value,
  max,
  onChange,
  suffix,
}: {
  id: string;
  label: string;
  hint: string;
  value: number;
  max: number;
  onChange: (v: number) => void;
  suffix: string;
}) {
  return (
    <div>
      <label htmlFor={id} className="text-sm font-semibold">
        {label}
      </label>
      <p id={`${id}-hint`} className="text-sm text-ink-2">
        {hint}
      </p>
      <p className="mt-1.5 flex items-center gap-2 text-sm text-ink-2">
        <input
          id={id}
          type="number"
          min={0}
          max={max}
          step={5}
          value={value}
          aria-describedby={`${id}-hint`}
          onChange={(e) => onChange(Math.max(0, Math.min(max, Math.round(Number(e.target.value) || 0))))}
          className={cn(field, "w-20 text-center tabular-nums")}
        />
        {suffix}
      </p>
    </div>
  );
}

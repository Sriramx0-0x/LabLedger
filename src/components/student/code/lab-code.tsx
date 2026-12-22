"use client";
/**
 * The student's lab program: write C, run it against the examples (free, as often
 * as you like), then Submit for the mark (hidden tests, marked with the rubric;
 * 3 attempts, best counts). The editor can go full screen (button top-left).
 * The code is kept as a draft in this browser, so a refresh or a dropped
 * connection doesn't lose it.
 */
import { CheckCircle, CornersIn, CornersOut, Play, UploadSimple, XCircle } from "@phosphor-icons/react";
import { AnimatePresence } from "framer-motion";
import { useRouter } from "next/navigation";
import { useCallback, useEffect, useRef, useState, useTransition } from "react";
import { type RunOutcome, runCode, type SubmitOutcome, submitCode, type TestRow } from "@/app/actions/code";
import { Button } from "@/components/ui/button";
import { cn } from "@/lib/utils";
import { CodeEditor } from "./code-editor";
import { LabClock } from "./lab-clock";
import { TerminalLoader } from "./terminal-loader";

export type LabCodeProps = {
  studentId: string;
  subjectId: string;
  labNumber: number;
  maxMark: number;
  starterCode: string;
  examples: { input: string; expected: string }[];
  attemptsLeft: number;
  /** null = Submit is open; otherwise why not, in plain words */
  submitBlocked: string | null;
  /** shown (folded) in full screen, so the task is still at hand */
  title: string;
  statement: string;
  /** time left (timetable) and submits: shown above the editor, top right in full screen */
  clock: { endsAt: string | null; startsAt: string; live: boolean; maxAttempts: number };
};

/** A loader that flashes for 200 ms reads as a glitch; once shown, keep it up long enough to read. */
const LOADER_MIN = () => new Promise((r) => setTimeout(r, 900));

type Result = { kind: "run"; r: RunOutcome } | { kind: "submit"; r: SubmitOutcome } | null;

export function LabCode({
  studentId,
  subjectId,
  labNumber,
  maxMark,
  starterCode,
  examples,
  attemptsLeft,
  submitBlocked,
  title,
  statement,
  clock,
}: LabCodeProps) {
  const router = useRouter();
  const draftKey = `ll-code:${studentId}:${subjectId}:${labNumber}`; // lab PCs are shared: a draft opens only for its writer
  const [code, setCode] = useState(starterCode);
  const [custom, setCustom] = useState<string | null>(null);
  const [confirming, setConfirming] = useState(false);
  const [result, setResult] = useState<Result>(null);
  const [pending, start] = useTransition();
  const [busy, setBusy] = useState<"run" | "custom" | "submit" | null>(null);
  const { box, full, toggle } = useFullScreen();

  // restore the draft once, then keep saving it
  useEffect(() => {
    try {
      const saved = localStorage.getItem(draftKey);
      if (saved) setCode(saved);
    } catch {
      /* storage blocked: start from the starter code */
    }
  }, [draftKey]);
  useEffect(() => {
    const id = setTimeout(() => {
      try {
        localStorage.setItem(draftKey, code);
      } catch {
        /* fine */
      }
    }, 400);
    return () => clearTimeout(id);
  }, [code, draftKey]);

  const run = (withInput: boolean) => {
    setBusy(withInput ? "custom" : "run");
    setConfirming(false);
    start(async () => {
      const [r] = await Promise.all([
        runCode({ subjectId, labNumber, code, ...(withInput ? { customInput: custom ?? "" } : {}) }),
        LOADER_MIN(),
      ]);
      setResult({ kind: "run", r });
      setBusy(null);
    });
  };
  const submit = () => {
    setBusy("submit");
    setConfirming(false);
    start(async () => {
      const [r] = await Promise.all([submitCode({ subjectId, labNumber, code }), LOADER_MIN()]);
      setResult({ kind: "submit", r });
      setBusy(null);
      if (r.ok) router.refresh(); // attempts and best mark
    });
  };

  return (
    <div
      ref={box}
      className={cn("space-y-4", full && "fixed inset-0 z-50 overflow-y-auto bg-paper px-4 py-4 sm:px-6")}
      {...(full ? { role: "dialog", "aria-modal": true, "aria-label": `Lab ${labNumber} program, full screen` } : {})}
    >
      <div className="flex items-center gap-3">
        <Button
          onClick={toggle}
          variant="outline"
          size="icon"
          aria-pressed={full}
          aria-label={full ? "Leave full screen" : "Full screen editor"}
          title={full ? "Leave full screen (Esc)" : "Full screen editor"}
        >
          {full ? <CornersIn weight="bold" aria-hidden /> : <CornersOut weight="bold" aria-hidden />}
        </Button>
        {full && <p className="min-w-0 flex-1 truncate font-semibold">{title}</p>}
        {full && (
          <div className="ml-auto shrink-0">
            <LabClock {...clock} attemptsLeft={attemptsLeft} compact />
          </div>
        )}
      </div>
      {!full && <LabClock {...clock} attemptsLeft={attemptsLeft} />}
      {full && (
        <details className="rounded-lg border border-rule bg-paper-light px-4 py-2">
          <summary className="cursor-pointer py-1 font-semibold">The task</summary>
          <div className="space-y-3 pt-2 pb-2 leading-relaxed">
            {statement.split(/\n\s*\n/).map((p, i) => (
              <p key={i} className="whitespace-pre-line">
                {p}
              </p>
            ))}
          </div>
        </details>
      )}
      <CodeEditor
        value={code}
        onChange={setCode}
        label={`C program for Lab ${labNumber}`}
        minHeight={full ? "max(20rem, calc(100dvh - 16.5rem))" : "24rem"}
      />

      <div className="flex flex-wrap items-center gap-3">
        <Button onClick={() => run(false)} disabled={pending || examples.length === 0} variant="outline" size="lg">
          <Play weight="fill" aria-hidden /> {busy === "run" ? "Running…" : "Run the examples"}
        </Button>
        <Button onClick={() => setCustom(custom == null ? "" : null)} variant="ghost" size="lg" aria-expanded={custom != null}>
          {custom == null ? "Run with my own input" : "Hide my input"}
        </Button>
        <span className="flex-1" />
        {submitBlocked ? (
          <p className="max-w-sm text-sm text-ink-2">{submitBlocked}</p>
        ) : confirming ? (
          <span className="flex flex-wrap items-center gap-2 rounded-lg bg-marker/40 px-3 py-2">
            <span className="text-sm font-semibold">
              This uses 1 of your {attemptsLeft} {attemptsLeft === 1 ? "submit" : "submits"} left.
            </span>
            <Button onClick={submit} size="sm">
              Submit now
            </Button>
            <Button onClick={() => setConfirming(false)} size="sm" variant="ghost">
              Cancel
            </Button>
          </span>
        ) : (
          <Button onClick={() => setConfirming(true)} disabled={pending} size="lg">
            <UploadSimple weight="bold" aria-hidden /> {busy === "submit" ? "Checking…" : `Submit for marks (${attemptsLeft} left)`}
          </Button>
        )}
      </div>

      {custom != null && (
        <div className="rounded-lg border border-rule bg-paper-light p-4">
          <label htmlFor="ll-custom-input" className="text-sm font-semibold">
            Input for your program
          </label>
          <textarea
            id="ll-custom-input"
            value={custom}
            onChange={(e) => setCustom(e.target.value)}
            rows={4}
            spellCheck={false}
            className="mt-1.5 block w-full rounded-md border border-rule-strong bg-paper p-2.5 font-mono text-sm outline-none focus-visible:outline-2 focus-visible:outline-pen"
          />
          <Button onClick={() => run(true)} disabled={pending} variant="outline" className="mt-3">
            <Play weight="fill" aria-hidden /> {busy === "custom" ? "Running…" : "Run with this input"}
          </Button>
        </div>
      )}

      <section aria-live="polite" aria-busy={pending}>
        <AnimatePresence mode="wait" initial={false}>
          {busy ? (
            <TerminalLoader key="loading" mode={busy} />
          ) : (
            result && (
              <div key="result" className="result-in">
                <ResultView result={result} maxMark={maxMark} />
              </div>
            )
          )}
        </AnimatePresence>
      </section>
    </div>
  );
}

function ResultView({ result, maxMark }: { result: NonNullable<Result>; maxMark: number }) {
  const r = result.r;
  if (!r.ok) return <p className="rounded-lg border border-redpen/40 bg-redpen/8 p-4 font-semibold text-redpen">{r.error}</p>;
  const good = r.compiled && r.rows.length > 0 && r.rows.every((x) => x.verdict === "PASSED");
  return (
    <div className="rounded-lg border border-rule bg-paper-light">
      <div className="flex flex-wrap items-center gap-x-4 gap-y-1 border-b border-rule px-4 py-3">
        <p className={cn("flex items-center gap-2 text-lg font-bold", good ? "text-moss" : "text-redpen")}>
          {good ? <CheckCircle weight="fill" aria-hidden /> : <XCircle weight="fill" aria-hidden />}
          {r.verdict}
        </p>
        {result.kind === "submit" && result.r.ok && result.r.compiled && (
          <p className="text-[0.9375rem] text-ink-2">
            This attempt scores{" "}
            <strong className="text-ink">
              {result.r.score} out of {maxMark}
            </strong>{" "}
            ({result.r.passed} of {result.r.total} hidden tests fully right; small mistakes keep part of a test's marks).
            {result.r.warnings > 0 && result.r.warningPenalty > 0
              ? ` The compiler gave ${result.r.warnings} ${result.r.warnings === 1 ? "warning" : "warnings"}, which took ${result.r.warningPenalty}% off.`
              : ""}{" "}
            {result.r.teacherSet
              ? `Your teacher set your mark to ${result.r.best} by hand, so it stays.`
              : `Your best is ${result.r.best}.`}{" "}
            {result.r.attemptsLeft} {result.r.attemptsLeft === 1 ? "submit" : "submits"} left.
          </p>
        )}
      </div>
      {!r.compiled && (
        <div className="p-4">
          <p className="text-sm font-semibold">What the compiler said</p>
          <pre className="mt-2 max-h-80 overflow-auto rounded-md bg-paper p-3 font-mono text-sm whitespace-pre-wrap text-ink">
            {r.compileLog || "No message."}
          </pre>
        </div>
      )}
      {r.compiled && r.compileLog.trim() && (
        <details className="border-b border-rule px-4 py-2 text-sm">
          <summary className="cursor-pointer py-1 text-ink-2">Compiler warnings</summary>
          <pre className="mt-1 max-h-60 overflow-auto rounded-md bg-paper p-3 font-mono whitespace-pre-wrap">{r.compileLog}</pre>
        </details>
      )}
      <ul className="divide-y divide-rule">
        {r.rows.map((row) => (
          <Row key={row.label} row={row} />
        ))}
      </ul>
    </div>
  );
}

function Row({ row }: { row: TestRow }) {
  const ok = row.mistake === "NONE";
  // formatting slips and partly right output keep some marks: neither a tick nor a cross
  const part = row.mistake === "FORMAT" || row.mistake === "PARTIAL";
  const tone = ok ? "text-moss" : part ? "text-ink" : "text-redpen";
  const detail = row.input !== undefined;
  return (
    <li className="px-4 py-3">
      <p className="flex items-center gap-2 font-semibold">
        <span className={tone} aria-hidden>
          {ok ? "✓" : part ? "~" : "✗"}
        </span>
        {row.label}: <span className={tone}>{row.text}</span>
      </p>
      {detail && (
        <div className="mt-2 grid gap-3 sm:grid-cols-3">
          <Box title="Input" text={row.input ?? ""} />
          {row.expected !== undefined && <Box title="Expected output" text={row.expected} />}
          <Box title="Your output" text={row.output ?? ""} />
        </div>
      )}
    </li>
  );
}

function Box({ title, text }: { title: string; text: string }) {
  return (
    <div className="min-w-0">
      <p className="text-sm text-ink-2">{title}</p>
      <pre className="mt-1 max-h-48 overflow-auto rounded-md bg-paper p-2.5 font-mono text-sm whitespace-pre-wrap">
        {text === "" ? <span className="text-ink-3">(empty)</span> : text}
      </pre>
    </div>
  );
}

/**
 * Full screen for the editor. Uses the browser's Fullscreen API where it works on an
 * element; elsewhere (iPhone Safari) the box simply covers the window. Esc leaves
 * either way: the browser handles it for real full screen, this hook for the cover.
 */
function useFullScreen() {
  const box = useRef<HTMLDivElement>(null);
  const [full, setFull] = useState(false);

  useEffect(() => {
    const sync = () => setFull(document.fullscreenElement === box.current);
    document.addEventListener("fullscreenchange", sync);
    return () => document.removeEventListener("fullscreenchange", sync);
  }, []);

  // the window cover: Esc leaves, and the page behind doesn't scroll
  useEffect(() => {
    if (!full || document.fullscreenElement) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") setFull(false);
    };
    const overflow = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    document.addEventListener("keydown", onKey);
    return () => {
      document.body.style.overflow = overflow;
      document.removeEventListener("keydown", onKey);
    };
  }, [full]);

  const toggle = useCallback(() => {
    if (document.fullscreenElement) {
      void document.exitFullscreen();
    } else if (full) {
      setFull(false);
    } else if (document.fullscreenEnabled && box.current?.requestFullscreen) {
      box.current?.requestFullscreen().catch(() => setFull(true)); // refused (e.g. in an iframe): cover the window instead
    } else {
      setFull(true);
    }
  }, [full]);

  return { box, full, toggle };
}

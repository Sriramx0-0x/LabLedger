import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { PageFrame } from "@/components/shell/page-frame";
import { CodeEditor } from "@/components/student/code/code-editor";
import { CodeMarkAdjust } from "@/components/teacher/code-mark-adjust";
import { AuthzError, teacherLabStudent } from "@/lib/authz";
import { STREAM_SLUG } from "@/lib/college";
import { db } from "@/lib/db";
import { gradingTests, MAX_ATTEMPTS } from "@/lib/problems";
import { type Mistake, mistakeText, VERDICT_TEXT } from "@/lib/runner/judge";
import { requireTeacher } from "@/lib/teacher";
import { Id } from "@/lib/validation";

export const metadata: Metadata = { title: "Student's C program" };

type Result = { mistake: Mistake; credit: number; weight: number; linesRight?: number; linesTotal?: number; output?: string };

/**
 * One student's submits for one lab's C program: their code, how each hidden test
 * went and why it cost what it did, and the teacher's adjustment. Only a teacher of
 * this subject, for a student in this lab's batch (teacherLabStudent).
 */
export default async function StudentCodePage({ params }: { params: Promise<{ id: string; studentId: string }> }) {
  const { id, studentId } = await params;
  if (!Id.safeParse(id).success || !Id.safeParse(studentId).success) notFound();
  const { session } = await requireTeacher(`/teacher/session/${id}/code/${studentId}`);
  let ctx: Awaited<ReturnType<typeof teacherLabStudent>>;
  try {
    ctx = await teacherLabStudent(id, studentId);
  } catch (e) {
    if (e instanceof AuthzError) notFound();
    throw e;
  }
  const { lab, student } = ctx;
  const subject = lab.subject;

  const problem = await db.labProblem.findUnique({
    where: { subjectId_labNumber: { subjectId: subject.id, labNumber: lab.labNumber } },
    include: { tests: { orderBy: { position: "asc" } } },
  });
  const entry = await db.labEntry.findUnique({ where: { sessionId_studentId: { sessionId: lab.id, studentId } } });
  const attempts =
    entry && problem
      ? await db.codeSubmission.findMany({ where: { entryId: entry.id, problemId: problem.id }, orderBy: { attemptNo: "desc" } })
      : [];
  const hidden = problem ? gradingTests(problem.tests) : [];
  const sec = lab.batch.section;
  const batchHref = `/teacher/${subject.code.toLowerCase()}/${sec.year}/${STREAM_SLUG[sec.stream]}-${sec.name.toLowerCase()}-${lab.batch.number}`;

  return (
    <PageFrame
      session={session}
      wide
      trail={[
        { label: subject.name, href: `/teacher/${subject.code.toLowerCase()}` },
        { label: `Batch ${lab.batch.number}`, href: batchHref },
        { label: `Lab ${lab.labNumber}: ${student.name}` },
      ]}
      title={`${student.name}, Lab ${lab.labNumber} program`}
      lead={`${student.usn}. ${attempts.length} of ${MAX_ATTEMPTS} submits used.`}
    >
      {!problem ? (
        <p className="text-ink-2">Lab {lab.labNumber} has no C program.</p>
      ) : (
        <div className="space-y-10">
          <section aria-labelledby="mark-h" className="rounded-lg border border-rule bg-paper-light p-5">
            <h2 id="mark-h" className="text-xl font-bold">
              Code mark:{" "}
              {entry?.codeMark != null ? (
                <span className="tabular-nums">
                  {entry.codeMark} / {subject.maxMark}
                </span>
              ) : (
                "not marked"
              )}
            </h2>
            <p className="mt-1 text-ink-2">
              {entry?.codeMarkByTeacher
                ? "You set this mark by hand. New submits are recorded but don't change it."
                : "Automatic: the best submit, marked with this problem's rubric."}{" "}
              Rubric: formatting-only mistakes keep {problem.formatCredit}% of a test, partly right output up to {problem.partialCredit}%
              (by lines right), compiler warnings take {problem.warningPenalty}% off.
            </p>
            <div className="mt-4">
              <CodeMarkAdjust
                sessionId={lab.id}
                studentId={studentId}
                maxMark={subject.maxMark}
                current={entry?.codeMark ?? null}
                teacherSet={entry?.codeMarkByTeacher ?? false}
                locked={!!lab.lockedAt}
              />
            </div>
          </section>

          {attempts.length === 0 && <p className="text-ink-2">No submits yet.</p>}

          {attempts.map((a) => {
            const results = (Array.isArray(a.results) ? a.results : []) as Result[];
            return (
              <section key={a.id} aria-labelledby={`a${a.attemptNo}`} className="space-y-4">
                <h2 id={`a${a.attemptNo}`} className="text-xl font-bold">
                  Submit {a.attemptNo}: <span className="tabular-nums">{a.score}</span> / {subject.maxMark}
                  <span className="ml-3 text-base font-normal text-ink-2" data-volatile>
                    {VERDICT_TEXT[a.verdict]}, {a.passed} of {a.total} tests fully right
                    {a.warnings > 0 ? `, ${a.warnings} compiler ${a.warnings === 1 ? "warning" : "warnings"}` : ""},{" "}
                    {a.createdAt.toLocaleString("en-IN", { dateStyle: "medium", timeStyle: "short", timeZone: "Asia/Kolkata" })}
                  </span>
                </h2>
                <div className="grid gap-6 xl:grid-cols-2">
                  <div className="min-w-0">
                    <CodeEditor value={a.code} label={`Submit ${a.attemptNo} code`} readOnly minHeight="22rem" />
                    {a.compileLog && (
                      <details className="mt-2 text-sm">
                        <summary className="cursor-pointer py-1 text-ink-2">Compiler messages</summary>
                        <pre className="mt-1 max-h-60 overflow-auto rounded-md bg-paper p-3 font-mono whitespace-pre-wrap">
                          {a.compileLog}
                        </pre>
                      </details>
                    )}
                  </div>
                  <ol className="min-w-0 space-y-3">
                    {results.length === 0 && (
                      <li className="text-ink-2">No per-test breakdown for this submit (made before the rubric existed).</li>
                    )}
                    {results.map((r, i) => {
                      const t = hidden[i];
                      return (
                        <li key={i} className="rounded-lg border border-rule bg-paper-light p-3">
                          <p className="font-semibold">
                            Test {i + 1}
                            {r.weight > 1 ? ` (counts ×${r.weight})` : ""}:{" "}
                            <span className={r.mistake === "NONE" ? "text-moss" : r.credit > 0 ? "text-ink" : "text-redpen"}>
                              {mistakeText(r)}
                            </span>
                          </p>
                          {r.mistake !== "NONE" && t && (
                            <div className="mt-2 grid gap-3 sm:grid-cols-3">
                              <Box title="Input" text={t.input} />
                              <Box title="Expected" text={t.expected} />
                              <Box title="They printed" text={r.output ?? ""} />
                            </div>
                          )}
                        </li>
                      );
                    })}
                  </ol>
                </div>
              </section>
            );
          })}
        </div>
      )}
    </PageFrame>
  );
}

function Box({ title, text }: { title: string; text: string }) {
  return (
    <div className="min-w-0">
      <p className="text-sm text-ink-2">{title}</p>
      <pre className="mt-1 max-h-40 overflow-auto rounded-md bg-paper p-2 font-mono text-sm whitespace-pre-wrap">
        {text === "" ? <span className="text-ink-3">(empty)</span> : text}
      </pre>
    </div>
  );
}

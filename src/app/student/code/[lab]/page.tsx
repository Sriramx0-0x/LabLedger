import type { Metadata } from "next";
import { notFound, redirect } from "next/navigation";
import { AccountMenu } from "@/components/shell/account-menu";
import { TopTrail } from "@/components/shell/top-trail";
import { LabCode } from "@/components/student/code/lab-code";
import { asStudent } from "@/lib/db";
import { MAX_ATTEMPTS } from "@/lib/problems";
import { isLive } from "@/lib/qr-token";
import { VERDICT_TEXT } from "@/lib/runner/judge";
import { requireRole } from "@/lib/session";

export const metadata: Metadata = { title: "Lab program" };

export default async function LabProgramPage({
  params,
  searchParams,
}: {
  params: Promise<{ lab: string }>;
  searchParams: Promise<{ subject?: string }>;
}) {
  const { lab } = await params;
  const { subject: code } = await searchParams;
  const labNumber = Number(lab);
  if (!Number.isInteger(labNumber) || labNumber < 1 || labNumber > 50) notFound();
  const session = await requireRole("STUDENT", `/student/code/${lab}${code ? `?subject=${encodeURIComponent(code)}` : ""}`);

  // All of this runs as the student role: RLS returns only published problems, only
  // their visible example tests, and only this student's own entry and attempts.
  const data = await asStudent(session.userId, async (tx) => {
    const student = await tx.student.findUnique({ where: { userId: session.userId }, include: { batch: { include: { section: true } } } });
    if (!student) return null;
    const subjects = await tx.subject.findMany({ where: { year: student.batch.section.year }, orderBy: { code: "asc" } });
    const subject = subjects.find((s) => s.code.toLowerCase() === code?.toLowerCase()) ?? subjects[0];
    if (!subject) return null;
    const problem = await tx.labProblem.findUnique({
      where: { subjectId_labNumber: { subjectId: subject.id, labNumber } },
      include: { tests: { orderBy: { position: "asc" } } },
    });
    if (!problem) return { student, subject, problem: null };
    const labSession = await tx.labSession.findUnique({
      where: { subjectId_batchId_labNumber: { subjectId: subject.id, batchId: student.batchId, labNumber } },
    });
    const entry = labSession
      ? await tx.labEntry.findUnique({ where: { sessionId_studentId: { sessionId: labSession.id, studentId: student.id } } })
      : null;
    const attempts = entry
      ? await tx.codeSubmission.findMany({
          where: { entryId: entry.id, problemId: problem.id },
          orderBy: { attemptNo: "asc" },
          select: { attemptNo: true, score: true, verdict: true, passed: true, total: true, createdAt: true },
        })
      : [];
    // today's timetable slot for this batch and subject: when the lab is meant to end
    const slot = await tx.labSlot.findUnique({
      where: { batchId_subjectId_weekday: { batchId: student.batchId, subjectId: subject.id, weekday: weekdayIST() } },
    });
    return { student, subject, problem, labSession, entry, attempts, slot };
  });
  if (!data) redirect("/login");
  if (!data.problem) notFound();
  const { subject, problem, labSession, entry, attempts, slot } = data;
  const live = !!labSession && isLive(labSession);
  // The lab has no end of its own; the timetable says when it should finish. A slot that
  // started before the lab was opened (teacher came late) still ends at the slot's end.
  const clock = {
    live,
    maxAttempts: MAX_ATTEMPTS,
    endsAt: live && slot ? atTodayIST(slot.end) : null,
    startsAt: (live && slot && atTodayIST(slot.start)) || (labSession?.openedAt ?? new Date()).toISOString(),
  };

  const left = MAX_ATTEMPTS - attempts.length;
  const submitBlocked = !labSession
    ? `Lab ${labNumber} hasn't been held yet. You can practise with Run now and submit once the lab is open.`
    : !isLive(labSession)
      ? `Lab ${labNumber} has ended, so submits are closed. Run still works for practice.`
      : labSession.lockedAt
        ? `Lab ${labNumber}'s marks are locked.`
        : !entry?.present
          ? `Check in to Lab ${labNumber} first by scanning the QR code on the lab screen.`
          : left <= 0
            ? `You've used all ${MAX_ATTEMPTS} submits. Your best one counts.`
            : null;
  const paragraphs = problem.statement.split(/\n\s*\n/);

  return (
    <>
      <AccountMenu session={session} detail={data.student.usn} />
      <TopTrail
        trail={[{ label: "My labs", href: `/student?subject=${subject.code.toLowerCase()}` }, { label: `Lab ${labNumber} program` }]}
      />
      <main className="mx-auto w-full max-w-[88rem] px-4 pt-24 pb-20 sm:px-8 sm:pt-28">
        <h1 className="gilt text-[clamp(1.9rem,1.4rem+1.8vw,2.6rem)] leading-tight font-bold">{problem.title}</h1>
        <p className="mt-2 text-[0.9375rem] text-ink-2 sm:text-base">
          {subject.name}, Lab {labNumber}.{" "}
          {entry?.codeMark != null ? `Your best mark so far is ${entry.codeMark} out of ${subject.maxMark}.` : "Not marked yet."}
        </p>

        <div className="mt-8 grid gap-8 lg:grid-cols-[minmax(0,5fr)_minmax(0,7fr)]">
          <section aria-labelledby="task-h" className="min-w-0 self-start rounded-lg border border-rule bg-paper-light p-5 sm:p-6">
            <h2 id="task-h" className="text-xl font-bold">
              The task
            </h2>
            <div className="mt-3 space-y-3 leading-relaxed text-ink">
              {paragraphs.map((p, i) => (
                <p key={i} className="whitespace-pre-line">
                  {p}
                </p>
              ))}
            </div>

            {problem.tests.length > 0 && (
              <>
                <h2 className="mt-8 text-xl font-bold">Examples</h2>
                <div className="mt-3 space-y-4">
                  {problem.tests.map((t, i) => (
                    <div key={t.id} className="rounded-lg border border-rule bg-paper-light p-3">
                      <p className="text-sm font-semibold">Example {i + 1}</p>
                      <div className="mt-2 grid gap-3 sm:grid-cols-2">
                        <div className="min-w-0">
                          <p className="text-sm text-ink-2">Input</p>
                          <pre className="mt-1 overflow-auto rounded-md bg-paper p-2.5 font-mono text-sm whitespace-pre-wrap">
                            {t.input || <span className="text-ink-3">(none)</span>}
                          </pre>
                        </div>
                        <div className="min-w-0">
                          <p className="text-sm text-ink-2">Output</p>
                          <pre className="mt-1 overflow-auto rounded-md bg-paper p-2.5 font-mono text-sm whitespace-pre-wrap">
                            {t.expected}
                          </pre>
                        </div>
                      </div>
                    </div>
                  ))}
                </div>
              </>
            )}

            <h2 className="mt-8 text-xl font-bold">How it's marked</h2>
            <ul className="mt-2 list-disc space-y-1 pl-5 text-ink-2">
              <li>Run checks your program against the examples. Use it as often as you like; it doesn't count.</li>
              <li>
                Submit runs it on hidden tests and gives a mark out of {subject.maxMark}. You get {MAX_ATTEMPTS} submits and your best one
                counts. One that doesn't compile isn't counted.
              </li>
              <li>
                Each test is judged by how serious the mistake is. A right answer with different formatting (spacing, capitals, a missing
                label, an extra “Enter a number” prompt) keeps {problem.formatCredit}% of that test. Output that's partly right keeps up to{" "}
                {problem.partialCredit}%, depending on how many lines are right. A wrong answer, a crash or running too long gets nothing
                for that test.
              </li>
              {problem.warningPenalty > 0 && (
                <li>If the compiler gives warnings, {problem.warningPenalty}% comes off the mark. Run shows them, so fix them first.</li>
              )}
              <li>Each test may run for {(problem.timeLimitMs / 1000).toLocaleString("en-IN")} seconds at most.</li>
            </ul>
          </section>

          <section aria-label="Your program" className="min-w-0">
            <LabCode
              studentId={data.student.id}
              subjectId={subject.id}
              labNumber={labNumber}
              maxMark={subject.maxMark}
              starterCode={problem.starterCode}
              examples={problem.tests.map((t) => ({ input: t.input, expected: t.expected }))}
              attemptsLeft={left}
              submitBlocked={submitBlocked}
              title={problem.title}
              statement={problem.statement}
              clock={clock}
            />

            {attempts.length > 0 && (
              <div className="mt-8">
                <h2 className="text-xl font-bold">Your submits</h2>
                <table className="mt-3 w-full overflow-hidden rounded-lg border border-rule bg-paper-light text-left text-[0.9375rem]">
                  <thead className="border-b border-rule text-sm text-ink-2">
                    <tr>
                      <th scope="col" className="px-4 py-2 font-semibold">
                        Attempt
                      </th>
                      <th scope="col" className="px-4 py-2 font-semibold">
                        Result
                      </th>
                      <th scope="col" className="px-4 py-2 text-right font-semibold">
                        Mark
                      </th>
                      <th scope="col" className="px-4 py-2 text-right font-semibold">
                        When
                      </th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-rule">
                    {attempts.map((a) => (
                      <tr key={a.attemptNo}>
                        <td className="px-4 py-2.5">{a.attemptNo}</td>
                        <td className="px-4 py-2.5">
                          {VERDICT_TEXT[a.verdict]}, {a.passed} of {a.total} tests
                        </td>
                        <td className="px-4 py-2.5 text-right font-semibold tabular-nums">
                          {a.score} / {subject.maxMark}
                        </td>
                        <td className="px-4 py-2.5 text-right text-ink-2 tabular-nums" data-volatile>
                          {a.createdAt.toLocaleTimeString("en-IN", { hour: "numeric", minute: "2-digit", timeZone: "Asia/Kolkata" })}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </section>
        </div>
      </main>
    </>
  );
}

/** Today's weekday in college time (India), 1 = Monday ... 7 = Sunday, as LabSlot stores it. */
function weekdayIST(): number {
  const day = new Intl.DateTimeFormat("en-US", { weekday: "short", timeZone: "Asia/Kolkata" }).format(new Date());
  return ["Mon", "Tue", "Wed", "Thu", "Fri", "Sat", "Sun"].indexOf(day) + 1;
}

/** "16:00" today in India, as an ISO time. India has no daylight saving, so +05:30 is always right. */
function atTodayIST(hhmm: string): string | null {
  if (!/^\d{2}:\d{2}$/.test(hhmm)) return null;
  const date = new Intl.DateTimeFormat("en-CA", { timeZone: "Asia/Kolkata" }).format(new Date()); // YYYY-MM-DD
  return new Date(`${date}T${hhmm}:00+05:30`).toISOString();
}

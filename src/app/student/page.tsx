import type { Metadata } from "next";
import { redirect } from "next/navigation";
import { Reveal } from "@/components/motion/reveal";
import { Spotlight } from "@/components/motion/spotlight";
import { PageFrame } from "@/components/shell/page-frame";
import { AttendanceStrip } from "@/components/student/attendance-strip";
import { CalendarLauncher } from "@/components/student/calendar/calendar-launcher";
import { IdCard } from "@/components/student/id-card";
import { LabTable } from "@/components/student/lab-table";
import { ProgressChart } from "@/components/student/progress-chart";
import { ComponentBars } from "@/components/student/score-charts";
import { SubjectSwitch } from "@/components/student/subject-switch";
import { calendarFor } from "@/lib/calendar";
import { STREAM_LABEL, YEAR_LABEL } from "@/lib/college";
import { db } from "@/lib/db";
import { type EntryLike, labScore, MARK_FIELDS, summarise } from "@/lib/marks";
import { requireRole } from "@/lib/session";

export const metadata: Metadata = { title: "My lab book" };

export default async function StudentHome({ searchParams }: { searchParams: Promise<{ subject?: string }> }) {
  const session = await requireRole("STUDENT", "/student");
  const { subject: code } = await searchParams;
  const student = await db.student.findUnique({
    where: { userId: session.userId },
    include: { batch: { include: { section: true } } },
  });
  if (!student) redirect("/login");
  const { section } = student.batch;

  const subjects = await db.subject.findMany({ where: { year: section.year }, orderBy: { code: "asc" } });
  const subject = subjects.find((s) => s.code.toLowerCase() === code?.toLowerCase()) ?? subjects[0];

  const sessions = subject
    ? await db.labSession.findMany({
        where: { batchId: student.batchId, subjectId: subject.id },
        orderBy: { labNumber: "asc" },
        include: { entries: true },
      })
    : [];

  const mine: (EntryLike & { live: boolean })[] = sessions.map((s) => {
    const e = s.entries.find((x) => x.studentId === student.id);
    return {
      labNumber: s.labNumber,
      live: s.status === "OPEN",
      present: e?.present ?? false,
      recordMark: e?.recordMark ?? null,
      testMark: e?.testMark ?? null,
      portalMark1: e?.portalMark1 ?? null,
      portalMark2: e?.portalMark2 ?? null,
    };
  });
  const max = subject?.maxMark ?? 5;
  const summary = summarise(
    mine.filter((m) => !m.live || m.present),
    max,
  );

  // Class average only: never another student's mark. Withheld while a lab is still open or
  // when fewer than 3 students are marked, since a tiny average would reveal someone's score.
  const MIN_COHORT = 3;
  const classAvg = sessions.map((s) => {
    const scores = s.entries
      .filter((e) => e.present)
      .map((e) => labScore({ ...e, labNumber: s.labNumber }))
      .filter((v): v is number => v != null);
    const show = s.status === "CLOSED" && scores.length >= MIN_COHORT;
    return { labNumber: s.labNumber, live: s.status === "OPEN", avg: show ? scores.reduce((a, b) => a + b, 0) / scores.length : null };
  });
  const components = MARK_FIELDS.map((f) => {
    const vals = mine.map((m) => m[f]).filter((v): v is number => v != null);
    return { field: f, avg: vals.length ? vals.reduce((a, b) => a + b, 0) / vals.length : null };
  });
  const best = summary.scores.reduce<{ labNumber: number; score: number } | null>(
    (b, s) => (s.score != null && (!b || s.score > b.score) ? { labNumber: s.labNumber, score: s.score } : b),
    null,
  );

  const calendar = await calendarFor(student.id, student.batchId, section.year);
  const group = `${STREAM_LABEL[section.stream]} ${section.name} · Batch ${student.batch.number}`;
  const first = student.name.split(" ")[0];

  return (
    <PageFrame
      session={session}
      eyebrow={`hey ${first?.toLowerCase()}`}
      title={
        <>
          Your <span className="italic text-pen">lab book</span>
        </>
      }
      lead={`${group} · ${YEAR_LABEL(section.year)}`}
      actions={
        <>
          {subjects.length > 1 && subject && (
            <SubjectSwitch subjects={subjects.map((s) => ({ code: s.code, name: s.name }))} current={subject.code} />
          )}
          <CalendarLauncher data={calendar} />
        </>
      }
    >
      <Spotlight label="Your scores compared with the class average" className="mx-auto w-full max-w-5xl">
        <ProgressChart
          mine={summary.scores}
          classAvg={classAvg}
          maxMark={max}
          yourAverage={summary.average}
          subject={subject?.name ?? ""}
        />
      </Spotlight>

      <section
        aria-label="Your card and attendance"
        className="mx-auto mt-16 grid w-full max-w-5xl items-center gap-10 lg:grid-cols-[minmax(0,380px)_minmax(0,1fr)]"
      >
        <IdCard
          name={student.name}
          usn={student.usn}
          photoUrl={student.photoUrl}
          programme={STREAM_LABEL[section.stream]}
          section={section.name}
          batch={student.batch.number}
          year={YEAR_LABEL(section.year)}
          subject={subject?.name ?? "No labs yet"}
          summary={summary}
          maxMark={max}
          best={best}
        />
        <div className="space-y-6">
          <AttendanceStrip
            scores={summary.scores}
            attendance={summary.attendance}
            total={subject?.labCount ?? 12}
            live={mine.find((m) => m.live)?.labNumber ?? null}
          />
          <ComponentBars components={components} maxMark={max} />
        </div>
      </section>

      <Reveal className="mx-auto mt-16 w-full max-w-5xl">
        <LabTable rows={mine} maxMark={max} />
      </Reveal>
    </PageFrame>
  );
}

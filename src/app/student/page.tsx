import type { Metadata } from "next";
import { redirect } from "next/navigation";
import { Reveal } from "@/components/motion/reveal";
import { Spotlight } from "@/components/motion/spotlight";
import { UserRibbon } from "@/components/shell/user-ribbon";
import { AttendanceStrip } from "@/components/student/attendance-strip";
import { CalendarLauncher } from "@/components/student/calendar/calendar-launcher";
import { isoWeekday, parse } from "@/components/student/calendar/dates";
import { Glance, type GlanceItem } from "@/components/student/glance";
import { IdCard } from "@/components/student/id-card";
import { LabTable } from "@/components/student/lab-table";
import { LabTools } from "@/components/student/lab-tools";
import { ProgressChart } from "@/components/student/progress-chart";
import { ComponentBars } from "@/components/student/score-charts";
import { SubjectSwitch } from "@/components/student/subject-switch";
import { type CalendarData, calendarFor } from "@/lib/calendar";
import { STREAM_LABEL, YEAR_LABEL } from "@/lib/college";
import { asStudent } from "@/lib/db";
import { type EntryLike, fmt, labScore, MARK_FIELDS, summarise, TIER_COLOR, tierFor } from "@/lib/marks";
import { requireRole } from "@/lib/session";

export const metadata: Metadata = { title: "My lab book" };

export default async function StudentHome({ searchParams }: { searchParams: Promise<{ subject?: string }> }) {
  const session = await requireRole("STUDENT", "/student");
  const { subject: code } = await searchParams;
  // Every query below runs as the STUDENT database role: Postgres row-level security
  // returns only this student's rows (see src/lib/db.ts and prisma/sql/rls.sql).
  const data = await asStudent(session.userId, async (tx) => {
    const student = await tx.student.findUnique({
      where: { userId: session.userId },
      include: { batch: { include: { section: true } } },
    });
    if (!student) return null;
    const { section } = student.batch;
    const subjects = await tx.subject.findMany({ where: { year: section.year }, orderBy: { code: "asc" } });
    const subject = subjects.find((s) => s.code.toLowerCase() === code?.toLowerCase()) ?? subjects[0];
    const sessions = subject
      ? await tx.labSession.findMany({
          where: { batchId: student.batchId, subjectId: subject.id },
          orderBy: { labNumber: "asc" },
          include: { entries: true }, // RLS: only THIS student's entry comes back
        })
      : [];
    // Classmates' marks for the class average: no ids or names, closed labs with 3+ present,
    // own batch only. Decided inside Postgres (labledger_classmate_marks in rls.sql).
    const classmates = subject
      ? await tx.$queryRaw<
          {
            lab_number: number;
            present: boolean;
            record_mark: number | null;
            test_mark: number | null;
            portal_mark1: number | null;
            portal_mark2: number | null;
          }[]
        >`SELECT * FROM labledger_classmate_marks(${subject.id})`
      : [];
    const calendar = await calendarFor(tx, student.id, student.batchId, section.year);
    return { student, section, subjects, subject, sessions, classmates, calendar };
  });
  if (!data) redirect("/login");
  const { student, section, subjects, subject, sessions, classmates, calendar } = data;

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
    const scores = classmates
      .filter((e) => e.lab_number === s.labNumber && e.present)
      .map((e) =>
        labScore({
          labNumber: s.labNumber,
          present: true,
          recordMark: e.record_mark,
          testMark: e.test_mark,
          portalMark1: e.portal_mark1,
          portalMark2: e.portal_mark2,
        }),
      )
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

  // first name only, sized to fit its column so it never runs under the hanging card
  const first = student.name.trim().split(/\s+/)[0] ?? student.name;
  const nameSize = `min(clamp(3.4rem, 2.2rem + 4.6vw, 6.2rem), ${Math.floor(560 / Math.max(first.length + 1, 6))}px)`;
  const live = mine.find((m) => m.live)?.labNumber ?? null;

  /* ---------------- at a glance ---------------- */
  const shown = classAvg.map((c) => c.avg).filter((v): v is number => v != null);
  const classMean = shown.length ? shown.reduce((a, b) => a + b, 0) / shown.length : null;
  const diff = summary.average != null && classMean != null ? summary.average - classMean : null;
  const upcoming = nextLab(calendar);
  const glance: GlanceItem[] = [
    {
      key: "avg",
      label: "your average",
      value: (
        <>
          {fmt(summary.average)}
          <span className="text-base text-ink-3"> / {max}</span>
        </>
      ),
      color: TIER_COLOR[tierFor(summary.average, max)],
      note: summary.scores.length ? `across ${summary.scores.filter((s) => s.score != null).length} marked labs` : "no marks yet",
    },
    {
      key: "class",
      label: "vs your class",
      value: diff == null ? "—" : Math.abs(diff) <= 0.15 ? "level" : `${Math.abs(diff).toFixed(1)}`,
      icon: diff == null ? undefined : diff > 0.15 ? "up" : diff < -0.15 ? "down" : "level",
      note:
        diff == null
          ? "shows up once a few labs are marked"
          : Math.abs(diff) <= 0.15
            ? `right on the class average (${fmt(classMean)})`
            : `${diff > 0 ? "above" : "below"} the class average of ${fmt(classMean)}`,
    },
    {
      key: "att",
      label: "attendance",
      value: `${summary.attendance.pct}%`,
      color: summary.attendance.pct < 75 ? "var(--pen-red)" : "var(--moss)",
      note: `${summary.attendance.attended} of ${summary.attendance.held} labs${summary.attendance.pct < 75 && summary.attendance.held ? " · below 75%" : ""}`,
    },
    live != null
      ? { key: "next", label: "right now", value: `Lab ${live}`, icon: "live", note: "is on: scan the QR in class to check in" }
      : upcoming
        ? {
            key: "next",
            label: "next lab",
            value: `Lab ${upcoming.labNumber}`,
            icon: "lab",
            note: `${upcoming.when} · ${upcoming.subject}`,
          }
        : { key: "next", label: "next lab", value: "—", note: "no more labs planned" },
  ];

  return (
    <>
      <UserRibbon session={session} />
      <main className="relative mx-auto flex min-h-dvh w-full max-w-[var(--container)] flex-col px-4 pb-20 sm:px-8">
        {/* ---------- hero: greeting · the hanging card · at a glance ---------- */}
        <section
          aria-label="You"
          className="grid items-center gap-x-10 gap-y-6 pt-20 lg:grid-cols-[minmax(0,1fr)_360px_minmax(0,1fr)] lg:pt-0"
        >
          <header className="text-center lg:pb-16 lg:text-left">
            <h1 className="leading-[0.95]">
              <span className="mb-3 block eyebrow text-pen">Welcome back</span>
              <span className="block break-words font-display font-semibold tracking-[-0.04em] text-ink" style={{ fontSize: nameSize }}>
                {first}
              </span>
            </h1>
            <p className="mt-4 text-sm text-ink-2">
              {STREAM_LABEL[section.stream]} {section.name} · Batch {student.batch.number} · {YEAR_LABEL(section.year)}
            </p>
            <div className="mt-6 flex flex-wrap items-center justify-center gap-3 lg:justify-start">
              <CalendarLauncher data={calendar} />
              <LabTools
                upcoming={upcoming ? { labNumber: upcoming.labNumber, subject: upcoming.subject, startsAt: upcoming.startsAt } : null}
              />
            </div>
            {subjects.length > 1 && subject && (
              <div className="mt-4 flex justify-center lg:justify-start">
                <SubjectSwitch subjects={subjects.map((s) => ({ code: s.code, name: s.name }))} current={subject.code} />
              </div>
            )}
          </header>

          <div>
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
          </div>

          <Glance items={glance} className="mx-auto w-full max-w-md grid-cols-2 lg:max-w-[260px] lg:grid-cols-1 lg:pb-10" />
        </section>

        {/* ---------- below the card: attendance, then how the marks add up ---------- */}
        <div className="mt-14 space-y-8">
          <div className="grid items-stretch gap-8 lg:grid-cols-2">
            <AttendanceStrip scores={summary.scores} attendance={summary.attendance} total={subject?.labCount ?? 12} live={live} />
            <ComponentBars components={components} maxMark={max} />
          </div>

          <Spotlight label="Your scores compared with the class average">
            <ProgressChart
              mine={summary.scores}
              classAvg={classAvg}
              maxMark={max}
              yourAverage={summary.average}
              subject={subject?.name ?? ""}
            />
          </Spotlight>
        </div>

        <Reveal className="mt-16 w-full">
          <LabTable rows={mine} maxMark={max} />
        </Reveal>
      </main>
    </>
  );
}

/** The next planned lab across the batch's weekly slots (same rule as the calendar's planned labs). */
function nextLab(cal: CalendarData) {
  let best: { t: number; labNumber: number; subject: string; start: string } | null = null;
  for (const s of cal.slots) {
    if (s.nextLab > s.labCount) continue;
    const ahead = (s.weekday - isoWeekday(cal.today) + 7) % 7 || 7;
    const t = parse(cal.today).getTime() + ahead * 86_400_000;
    if (!best || t < best.t || (t === best.t && s.start < best.start))
      best = { t, labNumber: s.nextLab, subject: s.subject, start: s.start };
  }
  if (!best) return null;
  const day = new Date(best.t).toLocaleDateString("en-IN", { weekday: "short", day: "numeric", month: "short", timeZone: "UTC" });
  const [h = 0, m = 0] = best.start.split(":").map(Number);
  const time = `${((h + 11) % 12) + 1}${m ? `:${String(m).padStart(2, "0")}` : ""} ${h < 12 ? "am" : "pm"}`;
  // slot times are college local time (IST)
  const startsAt = `${new Date(best.t).toISOString().slice(0, 10)}T${best.start}:00+05:30`;
  return { labNumber: best.labNumber, subject: best.subject, when: `${day}, ${time}`, startsAt };
}

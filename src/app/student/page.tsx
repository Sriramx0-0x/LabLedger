import type { Metadata } from "next";
import Link from "next/link";
import { redirect } from "next/navigation";
import { Reveal } from "@/components/motion/reveal";
import { Spotlight } from "@/components/motion/spotlight";
import { AccountMenu } from "@/components/shell/account-menu";
import { AttendanceStrip } from "@/components/student/attendance-strip";
import { CalendarLauncher } from "@/components/student/calendar/calendar-launcher";
import { isoWeekday, parse } from "@/components/student/calendar/dates";
import { Glance, type GlanceItem } from "@/components/student/glance";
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

export const metadata: Metadata = { title: "My labs" };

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
            code_mark: number | null;
          }[]
        >`SELECT * FROM labledger_classmate_marks(${subject.id})`
      : [];
    const calendar = await calendarFor(tx, student.id, student.batchId, section.year);
    // RLS: only published problems come back
    const problems = subject
      ? await tx.labProblem.findMany({
          where: { subjectId: subject.id },
          select: { labNumber: true, title: true },
          orderBy: { labNumber: "asc" },
        })
      : [];
    return { student, section, subjects, subject, sessions, classmates, calendar, problems };
  });
  if (!data) redirect("/login");
  const { student, section, subjects, subject, sessions, classmates, calendar, problems } = data;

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
      codeMark: e?.codeMark ?? null,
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
          codeMark: e.code_mark,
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

  // first name only, sized so a long name still fits on one line
  const first = student.name.trim().split(/\s+/)[0] ?? student.name;
  const nameSize = `min(clamp(2.6rem, 1.9rem + 3vw, 4.4rem), ${Math.floor(900 / Math.max(first.length + 1, 6))}px)`;
  const live = mine.find((m) => m.live)?.labNumber ?? null;

  /* ---------------- at a glance ---------------- */
  const shown = classAvg.map((c) => c.avg).filter((v): v is number => v != null);
  const classMean = shown.length ? shown.reduce((a, b) => a + b, 0) / shown.length : null;
  const diff = summary.average != null && classMean != null ? summary.average - classMean : null;
  const upcoming = nextLab(calendar);
  const glance: GlanceItem[] = [
    {
      key: "avg",
      label: "Your average",
      value: (
        <>
          {fmt(summary.average)}
          <span className="text-base text-ink-3"> / {max}</span>
        </>
      ),
      color: TIER_COLOR[tierFor(summary.average, max)],
      note: summary.scores.length ? `Across ${summary.scores.filter((s) => s.score != null).length} marked labs` : "No marks yet",
    },
    {
      key: "class",
      label: "Against your class",
      value: diff == null ? "Not yet" : Math.abs(diff) <= 0.15 ? "Level" : `${Math.abs(diff).toFixed(1)}`,
      icon: diff == null || Math.abs(diff) <= 0.15 ? undefined : diff > 0 ? "up" : "down",
      note:
        diff == null
          ? "Shows once a few labs are marked"
          : Math.abs(diff) <= 0.15
            ? `The class average is ${fmt(classMean)}`
            : `${diff > 0 ? "Above" : "Below"} the class average of ${fmt(classMean)}`,
    },
    {
      key: "att",
      label: "Attendance",
      value: `${summary.attendance.pct}%`,
      color: summary.attendance.pct < 75 ? "var(--pen-red)" : undefined,
      note:
        summary.attendance.pct < 75 && summary.attendance.held
          ? `${summary.attendance.attended} of ${summary.attendance.held} labs, under the 75% minimum`
          : `${summary.attendance.attended} of ${summary.attendance.held} labs`,
    },
    live != null
      ? {
          key: "next",
          label: "On now",
          value: `Lab ${live}`,
          note: mine.find((m) => m.live)?.present
            ? problems.some((p) => p.labNumber === live)
              ? "You're checked in. The lab program is below."
              : "You're checked in."
            : "Scan the QR code on the lab screen to check in",
        }
      : upcoming
        ? { key: "next", label: "Next lab", value: `Lab ${upcoming.labNumber}`, note: `${upcoming.when}, ${upcoming.subject}` }
        : { key: "next", label: "Next lab", value: "None planned", note: "No more labs this term" },
  ];

  return (
    <main className="relative mx-auto flex w-full max-w-[var(--container)] flex-col px-4 pb-20 sm:px-8">
      {/* ---------- top: who you are and the headline figures ---------- */}
      <section aria-label="You" className="pt-16 sm:pt-20">
        <header className="min-w-0">
          <h1 className="gilt break-words leading-[0.95] font-bold tracking-[-0.03em] text-ink" style={{ fontSize: nameSize }}>
            Hi {first}
          </h1>
          <p className="mt-4 w-fit text-[0.9375rem] text-ink-2">
            {STREAM_LABEL[section.stream]} {section.name}, batch {student.batch.number}, {YEAR_LABEL(section.year)}
          </p>
          {/* the dock: your account (profile, settings, log out), calendar and reminders in one bar.
                The children keep their own buttons; the dock just flattens them into one surface. */}
          <nav
            aria-label="Your account and tools"
            className="mt-6 inline-flex max-w-full flex-wrap items-center gap-1 rounded-2xl border border-rule bg-paper-light/95 p-1.5 shadow-card backdrop-blur-sm [&>button]:rounded-xl [&>button]:border-0 [&>button]:bg-transparent [&>button]:shadow-none [&>button:hover]:bg-paper-deep"
          >
            <AccountMenu session={session} detail={student.usn} inline />
            <span aria-hidden className="mx-1 hidden h-9 w-px bg-rule sm:block" />
            <CalendarLauncher data={calendar} />
            <LabTools
              upcoming={upcoming ? { labNumber: upcoming.labNumber, subject: upcoming.subject, startsAt: upcoming.startsAt } : null}
            />
          </nav>
          {subjects.length > 1 && subject && (
            <div className="mt-4 flex">
              <SubjectSwitch subjects={subjects.map((s) => ({ code: s.code, name: s.name }))} current={subject.code} />
            </div>
          )}
        </header>
        <Glance items={glance} layout="row" className="mt-8" />
      </section>

      {/* ---------- the centrepiece: you against the class average (opens in 3D on the first visit) ---------- */}
      <Spotlight label="Your scores compared with the class average" className="mt-8">
        <ProgressChart
          mine={summary.scores}
          classAvg={classAvg}
          maxMark={max}
          yourAverage={summary.average}
          subject={subject?.name ?? ""}
          intro
          figures={false}
        />
      </Spotlight>

      {/* ---------- right under it: attendance, and how the marks add up ---------- */}
      <div className="mt-8 grid items-stretch gap-8 lg:grid-cols-2">
        <AttendanceStrip scores={summary.scores} attendance={summary.attendance} total={subject?.labCount ?? 12} live={live} />
        <ComponentBars components={components} maxMark={max} />
      </div>

      {/* ---------- the lab programs (C), when the teacher has published any ---------- */}
      {subject && problems.length > 0 && (
        <section aria-labelledby="programs-h" className="mt-14">
          <h2 id="programs-h" className="text-2xl font-bold">
            Lab programs
          </h2>
          <ul className="mt-4 divide-y divide-rule overflow-hidden rounded-lg border border-rule bg-paper-light">
            {problems.map((p) => {
              const m = mine.find((x) => x.labNumber === p.labNumber);
              const on = m?.live;
              return (
                <li key={p.labNumber}>
                  <Link
                    href={`/student/code/${p.labNumber}?subject=${subject.code.toLowerCase()}`}
                    className="group flex flex-wrap items-center gap-x-4 gap-y-1 px-5 py-4 transition-colors hover:bg-paper-deep/60"
                  >
                    <span className="w-16 shrink-0 font-semibold text-ink-2">Lab {p.labNumber}</span>
                    <span className="min-w-0 flex-1 font-semibold text-ink group-hover:text-pen">{p.title}</span>
                    {on && <span className="rounded-md bg-redpen px-2 py-0.5 text-sm font-semibold text-primary-foreground">On now</span>}
                    <span className="text-[0.9375rem] text-ink-2 tabular-nums">
                      {m?.codeMark != null ? `Best ${m.codeMark} / ${max}` : "Not submitted"}
                    </span>
                  </Link>
                </li>
              );
            })}
          </ul>
        </section>
      )}

      <Reveal className="mt-16 w-full">
        <LabTable rows={mine} maxMark={max} />
      </Reveal>
    </main>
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

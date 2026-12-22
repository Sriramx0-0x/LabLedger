import type { Metadata } from "next";
import { redirect } from "next/navigation";
import { PageFrame } from "@/components/shell/page-frame";
import { IdCard } from "@/components/student/id-card";
import { STREAM_LABEL, YEAR_LABEL } from "@/lib/college";
import { asStudent } from "@/lib/db";
import { type EntryLike, summarise } from "@/lib/marks";
import { requireRole } from "@/lib/session";

export const metadata: Metadata = { title: "Profile" };

/**
 * The student's profile: their ID card (moved here from the home page, which is about
 * marks) and their details in plain words.
 *
 * Same protections as the home page: the role check runs on the server, and every
 * query runs as the STUDENT database login, so row-level security only ever returns
 * this student's own rows (src/lib/db.ts, prisma/sql/rls.sql).
 */
export default async function ProfilePage() {
  const session = await requireRole("STUDENT", "/student/profile");

  const data = await asStudent(session.userId, async (tx) => {
    const student = await tx.student.findUnique({
      where: { userId: session.userId },
      include: { batch: { include: { section: true } } },
    });
    if (!student) return null;
    const { section } = student.batch;
    const subject = await tx.subject.findFirst({ where: { year: section.year }, orderBy: { code: "asc" } });
    const sessions = subject
      ? await tx.labSession.findMany({
          where: { batchId: student.batchId, subjectId: subject.id },
          orderBy: { labNumber: "asc" },
          include: { entries: true }, // RLS: only THIS student's entry comes back
        })
      : [];
    return { student, section, subject, sessions };
  });
  if (!data) redirect("/login");
  const { student, section, subject, sessions } = data;

  const mine: EntryLike[] = sessions
    .filter((s) => s.status !== "OPEN")
    .map((s) => {
      const e = s.entries.find((x) => x.studentId === student.id);
      return {
        labNumber: s.labNumber,
        present: e?.present ?? false,
        recordMark: e?.recordMark ?? null,
        testMark: e?.testMark ?? null,
        portalMark1: e?.portalMark1 ?? null,
        portalMark2: e?.portalMark2 ?? null,
        codeMark: e?.codeMark ?? null,
      };
    });
  const max = subject?.maxMark ?? 5;
  const summary = summarise(mine, max);
  const best = summary.scores.reduce<{ labNumber: number; score: number } | null>(
    (b, s) => (s.score != null && (!b || s.score > b.score) ? { labNumber: s.labNumber, score: s.score } : b),
    null,
  );

  const details: [string, string][] = [
    ["Name", student.name],
    ["USN", student.usn],
    ["Programme", `${STREAM_LABEL[section.stream]} ${section.name}`],
    ["Batch", String(student.batch.number)],
    ["Year", YEAR_LABEL(section.year)],
  ];

  return (
    <PageFrame
      session={session}
      title="Profile"
      lead="Your student ID and the details your college has on record."
      trail={[{ label: "My labs", href: "/student" }, { label: "Profile" }]}
    >
      <div className="grid items-start gap-10 lg:grid-cols-[minmax(0,1fr)_360px]">
        <section aria-labelledby="details-h" className="rounded-lg border border-rule bg-paper-light p-5 sm:p-6">
          <h2 id="details-h" className="text-xl font-bold">
            Your details
          </h2>
          <dl className="mt-4 divide-y divide-rule">
            {details.map(([k, v]) => (
              <div key={k} className="flex flex-wrap items-baseline justify-between gap-x-6 gap-y-1 py-3">
                <dt className="text-[0.9375rem] text-ink-2">{k}</dt>
                <dd className={k === "USN" ? "type-usn font-semibold" : "font-semibold"}>{v}</dd>
              </div>
            ))}
          </dl>
          <p className="mt-4 text-sm text-ink-2">Something wrong here? Tell your teacher; they can correct it.</p>
        </section>

        <section aria-label="Your ID card">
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
        </section>
      </div>
    </PageFrame>
  );
}

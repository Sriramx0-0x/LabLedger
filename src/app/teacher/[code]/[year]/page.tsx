import { notFound } from "next/navigation";
import { Reveal } from "@/components/motion/reveal";
import { PageFrame } from "@/components/shell/page-frame";
import { BatchPicker } from "@/components/teacher/batch-picker";
import { STREAM_LABEL, STREAM_SLUG, YEAR_LABEL } from "@/lib/college";
import { db } from "@/lib/db";
import { labScore } from "@/lib/marks";
import { requireTeacherSubject } from "@/lib/teacher";

export default async function ChooseSection({ params }: { params: Promise<{ code: string; year: string }> }) {
  const { code, year: y } = await params;
  const year = Number(y);
  const { session, subject, subjects } = await requireTeacherSubject(code, `/teacher/${code}/${y}`);
  if (year !== subject.year) notFound();

  const sections = await db.section.findMany({
    where: { year },
    orderBy: [{ stream: "asc" }, { name: "asc" }],
    include: {
      batches: {
        orderBy: { number: "asc" },
        include: {
          _count: { select: { students: true } },
          sessions: {
            where: { subjectId: subject.id },
            include: { entries: { include: { sheets: { where: { status: "NEEDS_REVIEW" }, select: { id: true } } } } },
          },
        },
      },
    },
  });

  const streams = (["CSE", "CSE_AIML"] as const).map((stream) => ({
    stream,
    label: STREAM_LABEL[stream],
    sections: sections
      .filter((s) => s.stream === stream)
      .map((s) => ({
        name: s.name,
        batches: s.batches.map((b) => {
          const entries = b.sessions.flatMap((x) => x.entries.map((e) => ({ ...e, labNumber: x.labNumber })));
          const scores = entries.map(labScore).filter((v): v is number => v != null);
          const open = b.sessions.find((x) => x.status === "OPEN");
          return {
            number: b.number,
            href: `/teacher/${code}/${year}/${STREAM_SLUG[stream]}-${s.name.toLowerCase()}-${b.number}`,
            students: b._count.students,
            labsHeld: b.sessions.length,
            average: scores.length ? scores.reduce((a, v) => a + v, 0) / scores.length : null,
            liveLab: open?.labNumber ?? null,
            reviews: b.sessions.reduce((n, x) => n + x.entries.reduce((m, e) => m + e.sheets.length, 0), 0),
          };
        }),
      })),
  }));

  return (
    <PageFrame
      session={session}
      wide
      trail={[
        ...(subjects.length > 1 ? [{ label: "Subjects", href: "/teacher" }] : []),
        { label: subject.name, href: `/teacher/${code}` },
        { label: YEAR_LABEL(year) },
      ]}
      eyebrow={`${subject.code} · ${YEAR_LABEL(year)}`}
      title="Pick a section and batch"
      lead="Each section has two batches. The colour strip is the batch average so far: red is weak, green is strong."
    >
      <Reveal className="space-y-12" selector=":scope > section">
        {streams.map((st) => (
          <section key={st.stream} aria-labelledby={`h-${st.stream}`}>
            <div className="mb-5 flex items-baseline gap-3">
              <h2 id={`h-${st.stream}`} className="font-display text-3xl font-semibold">
                {st.label}
              </h2>
              <span className="h-px flex-1 bg-rule" />
              <span className="font-hand text-xl text-ink-3">{st.sections.length} sections</span>
            </div>
            <BatchPicker stream={st.label} sections={st.sections} maxMark={subject.maxMark} />
          </section>
        ))}
      </Reveal>
    </PageFrame>
  );
}

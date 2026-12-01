import { notFound } from "next/navigation";
import { PageFrame } from "@/components/shell/page-frame";
import { ClassLedger } from "@/components/teacher/class-ledger";
import { ClassStats } from "@/components/teacher/class-stats";
import { LedgerActions } from "@/components/teacher/ledger-actions";
import { batchFromSlug, ledgerFor } from "@/lib/batch";
import { STREAM_LABEL, YEAR_LABEL } from "@/lib/college";
import { requireTeacherSubject } from "@/lib/teacher";

export default async function ClassPage({ params }: { params: Promise<{ code: string; year: string; batch: string }> }) {
  const { code, year: y, batch: slug } = await params;
  const year = Number(y);
  const here = `/teacher/${code}/${y}/${slug}`;
  const { session, subject, subjects } = await requireTeacherSubject(code, here);
  const batch = await batchFromSlug(slug, year);
  if (!batch || year !== subject.year) notFound();

  const { rows, labs } = await ledgerFor(batch.id, subject.id, subject.maxMark);
  const live = labs.find((l) => l.status === "OPEN") ?? null;
  const nextLab = Math.min(subject.labCount, (labs.at(-1)?.labNumber ?? 0) + 1);
  const label = `${STREAM_LABEL[batch.section.stream]} ${batch.section.name}`;

  return (
    <PageFrame
      session={session}
      wide
      trail={[
        ...(subjects.length > 1 ? [{ label: "Subjects", href: "/teacher" }] : []),
        { label: subject.name, href: `/teacher/${code}` },
        { label: YEAR_LABEL(year), href: `/teacher/${code}/${y}` },
        { label: `${label} · B${batch.number}` },
      ]}
      eyebrow={`${subject.code} · ${YEAR_LABEL(year)}`}
      title={
        <>
          {label} <span className="text-pen">batch {batch.number}</span>
        </>
      }
      lead={`${rows.length} students · ${labs.length} of ${subject.labCount} labs held`}
      actions={
        <LedgerActions
          subjectId={subject.id}
          batchId={batch.id}
          nextLab={nextLab}
          labCount={subject.labCount}
          heldLabs={labs.map((l) => l.labNumber)}
          live={live ? { id: live.id, labNumber: live.labNumber } : null}
          exportHref={`/api/export?subject=${subject.id}&batch=${batch.id}`}
          returnTo={here}
        />
      }
    >
      <ClassStats rows={rows} maxMark={subject.maxMark} />
      <ClassLedger
        rows={rows}
        labs={labs.map((l) => ({ id: l.id, labNumber: l.labNumber, live: l.status === "OPEN", locked: l.locked }))}
        maxMark={subject.maxMark}
        canUnlock={session.role === "ADMIN"}
      />
    </PageFrame>
  );
}

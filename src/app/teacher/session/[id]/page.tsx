import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { LiveSession } from "@/components/teacher/live-session";
import { STREAM_LABEL, STREAM_SLUG } from "@/lib/college";
import { db } from "@/lib/db";
import { WINDOW_SECONDS } from "@/lib/qr-token";
import { requireTeacher } from "@/lib/teacher";

export const metadata: Metadata = { title: "Live lab" };

export default async function SessionPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const { session: auth, subjects } = await requireTeacher(`/teacher/session/${id}`);
  const s = await db.labSession.findUnique({
    where: { id },
    include: { subject: true, batch: { include: { section: true } } },
  });
  if (!s || (auth.role !== "ADMIN" && !subjects.some((x) => x.id === s.subjectId))) notFound();
  const sec = s.batch.section;
  const back = `/teacher/${s.subject.code.toLowerCase()}/${sec.year}/${STREAM_SLUG[sec.stream]}-${sec.name.toLowerCase()}-${s.batch.number}`;

  return (
    <LiveSession
      id={s.id}
      labNumber={s.labNumber}
      subject={s.subject.name}
      group={`${STREAM_LABEL[sec.stream]} ${sec.name} · Batch ${s.batch.number}`}
      windowSeconds={WINDOW_SECONDS}
      back={back}
      initiallyOpen={s.status === "OPEN"}
    />
  );
}

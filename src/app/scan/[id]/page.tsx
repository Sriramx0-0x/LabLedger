import type { Metadata } from "next";
import Link from "next/link";
import { notFound, redirect } from "next/navigation";
import { ScanClient } from "@/components/student/scan-client";
import { buttonVariants } from "@/components/ui/button";
import { STREAM_LABEL } from "@/lib/college";
import { asStudent } from "@/lib/db";
import { isLive, verifyToken } from "@/lib/qr-token";
import { hit, RULES } from "@/lib/rate-limit";
import { studentForSession } from "@/lib/scan";
import { Id } from "@/lib/validation";

export const metadata: Metadata = { title: "Lab check-in" };
export const dynamic = "force-dynamic";

function Notice({ eyebrow, title, body }: { eyebrow: string; title: string; body: string }) {
  return (
    <main className="relative mx-auto flex min-h-dvh max-w-md flex-col items-center justify-center px-5 text-center">
      <p className="eyebrow text-pen">{eyebrow}</p>
      <h1 className="mt-1 font-display text-4xl font-semibold leading-tight">{title}</h1>
      <p className="mt-3 text-ink-2">{body}</p>
      <Link href="/student" className={`${buttonVariants({ variant: "outline", size: "lg" })} mt-8`}>
        Go to my marks
      </Link>
    </main>
  );
}

export default async function ScanPage({
  params,
  searchParams,
}: {
  params: Promise<{ id: string }>;
  searchParams: Promise<{ t?: string }>;
}) {
  const { id } = await params;
  const { t } = await searchParams;
  if (!Id.safeParse(id).success) notFound();
  const ctx = await studentForSession(id);

  if (ctx.error === "auth") redirect(`/login?next=${encodeURIComponent(`/scan/${id}${t ? `?t=${t}` : ""}`)}`);
  if (ctx.error === "missing")
    return (
      <Notice eyebrow="hmm" title="This lab doesn't exist" body="The QR may be from an old lab. Scan the one on your teacher's screen." />
    );
  if (ctx.error === "batch")
    return (
      <Notice
        eyebrow="wrong room?"
        title="This QR is for another batch"
        body={`It's for ${STREAM_LABEL[ctx.lab.batch.section.stream]} ${ctx.lab.batch.section.name}, batch ${ctx.lab.batch.number}. Check you're in the right lab.`}
      />
    );

  const { lab, student } = ctx;
  let { entry } = ctx;

  if (!isLive(lab))
    return (
      <Notice
        eyebrow="closed"
        title={`Lab ${lab.labNumber} isn't open`}
        body="Your teacher has ended this lab, so new check-ins and sheets can't be accepted."
      />
    );

  if (!entry?.present) {
    // First scan → needs a CURRENT code from the teacher's screen (it changes every 60 s, see qr-token.ts).
    const check = t ? verifyToken(lab.secret, t) : "invalid";
    // An old-but-real code is honest bad luck (slow sign-in, code flipped mid-scan): say so, don't count it.
    if (check === "expired")
      return (
        <Notice
          eyebrow="code changed"
          title="That code has expired"
          body="The code on your teacher's screen changes every minute. Scan it again now. You're signed in, so it takes a second."
        />
      );
    // Wrong codes ARE counted per student: guessing the 96-bit code is already hopeless,
    // and this keeps it that way (and stops a script hammering the page).
    const bad = check === "invalid";
    if (bad && !hit(`qr-bad:${student.id}`, RULES.qrBadToken).ok)
      return (
        <Notice eyebrow="slow down" title="Too many wrong codes" body="Wait a few minutes, then scan the code on your teacher's screen." />
      );
    if (bad)
      return (
        <Notice
          eyebrow="hmm"
          title="That QR code isn't for this lab"
          body="It may be from an earlier lab. Scan the code on your teacher's screen."
        />
      );
    // Check-in as the student role: RLS only lets them write their own entry, in their batch's lab.
    await asStudent(ctx.auth.userId, (tx) =>
      tx.labEntry.upsert({
        where: { sessionId_studentId: { sessionId: lab.id, studentId: student.id } },
        create: { sessionId: lab.id, studentId: student.id, present: true, scannedAt: new Date() },
        update: { present: true, scannedAt: new Date() },
      }),
    );
    // Drop the token from the URL so the link can't be shared.
    redirect(`/scan/${id}`);
  }

  const latest = (kind: "RECORD" | "TEST") => {
    const s = entry?.sheets.find((x) => x.kind === kind);
    return s ? { status: s.status, mark: s.readMark, reason: s.reason } : null;
  };
  entry = entry!;

  return (
    <ScanClient
      sessionId={lab.id}
      labNumber={lab.labNumber}
      subject={lab.subject.name}
      maxMark={lab.subject.maxMark}
      studentName={student.name.split(" ")[0] ?? student.name}
      scannedAt={entry.scannedAt?.toISOString() ?? null}
      initial={{ RECORD: latest("RECORD"), TEST: latest("TEST") }}
    />
  );
}

"use client";
/**
 * The teacher's QR screen: meant for the lab projector or monitor.
 * - QR rotates every WINDOW seconds (countdown ring shows when)
 * - polling = heartbeat; leaving this screen locks the lab for students in ~15 s
 * - live roster fills as students scan and their sheets are read
 * - Screen Wake Lock keeps the display awake while the lab is open (it would
 *   otherwise dim and sleep, and a sleeping screen ends the lab for students)
 */
import { ArrowLeft, Camera, CheckCircle, CircleNotch, Eye, Lightbulb, Stop, XCircle } from "@phosphor-icons/react";
import { AnimatePresence, motion } from "framer-motion";
import Link from "next/link";
import { QRCodeSVG } from "qrcode.react";
import { useEffect, useState } from "react";
import { closeLab } from "@/app/actions/teacher";
import { Button, buttonVariants } from "@/components/ui/button";
import { useWakeLock } from "@/lib/device";
import { cn } from "@/lib/utils";

type SheetInfo = {
  kind: string;
  status: "PROCESSING" | "ACCEPTED" | "NEEDS_REVIEW" | "REJECTED";
  readMark: number | null;
  reason: string | null;
} | null;
type RosterRow = { id: string; usn: string; name: string; present: boolean; scannedAt: string | null; record: SheetInfo; test: SheetInfo };
type Live = { status: "OPEN"; token: string; refreshIn: number; roster: RosterRow[] } | { status: "CLOSED" };

const POLL_MS = 3000;

export function LiveSession({
  id,
  labNumber,
  subject,
  group,
  windowSeconds,
  back,
  initiallyOpen,
}: {
  id: string;
  labNumber: number;
  subject: string;
  group: string;
  windowSeconds: number;
  back: string;
  initiallyOpen: boolean;
}) {
  const [live, setLive] = useState<Live | null>(null);
  const [origin, setOrigin] = useState("");
  const [now, setNow] = useState(() => Date.now());

  useEffect(() => setOrigin(window.location.origin), []);

  useEffect(() => {
    let alive = true;
    let timer: ReturnType<typeof setTimeout>;
    const poll = async () => {
      try {
        const res = await fetch(`/api/sessions/${id}/live`, { cache: "no-store" });
        if (res.ok && alive) setLive((await res.json()) as Live);
      } catch {
        /* network blip: try again next tick */
      }
      if (alive) timer = setTimeout(poll, POLL_MS);
    };
    if (initiallyOpen) void poll();
    else setLive({ status: "CLOSED" });
    return () => {
      alive = false;
      clearTimeout(timer);
    };
  }, [id, initiallyOpen]);

  // countdown ring, re-synced on every poll
  useEffect(() => {
    const t = setInterval(() => setNow(Date.now()), 250);
    return () => clearInterval(t);
  }, []);
  const [syncedAt, setSyncedAt] = useState(() => Date.now());
  useEffect(() => setSyncedAt(Date.now()), [live]);
  const remaining = live?.status === "OPEN" ? Math.max(0, live.refreshIn - (now - syncedAt)) : 0;
  const progress = remaining / (windowSeconds * 1000);

  const roster = live?.status === "OPEN" ? live.roster : [];
  const present = roster.filter((r) => r.present).length;
  const toCheck = roster.filter((r) => r.record?.status === "NEEDS_REVIEW" || r.test?.status === "NEEDS_REVIEW").length;
  const [confirmEnd, setConfirmEnd] = useState(false);
  const url = live?.status === "OPEN" && origin ? `${origin}/scan/${id}?t=${live.token}` : "";
  const awake = useWakeLock(live?.status === "OPEN");

  if (live?.status === "CLOSED") {
    return (
      <main className="relative mx-auto flex min-h-dvh max-w-lg flex-col items-center justify-center px-4 text-center">
        <p className="font-hand text-3xl text-redpen">closed</p>
        <h1 className="font-display text-5xl font-semibold">Lab {labNumber} has ended</h1>
        <p className="mt-3 text-ink-2">Students can no longer scan in or submit sheets.</p>
        <Link href={back} className={cn(buttonVariants({ size: "lg" }), "mt-8")}>
          <ArrowLeft weight="bold" /> Back to the ledger
        </Link>
      </main>
    );
  }

  return (
    <main className="relative mx-auto grid min-h-dvh w-full max-w-[88rem] items-center gap-10 px-4 pb-12 pt-24 lg:grid-cols-[minmax(0,1fr)_minmax(0,1.1fr)] lg:px-10">
      <section className="flex flex-col items-center text-center">
        <p className="font-hand text-3xl text-redpen -rotate-2">scan to sign in for</p>
        <h1 className="font-display text-[clamp(3rem,2rem+4vw,6rem)] font-semibold leading-none">
          Lab <span className="italic text-pen">{labNumber}</span>
        </h1>
        <p className="mt-2 text-ink-2">
          {subject} · {group}
        </p>

        <div className="relative mt-8">
          {/* countdown ring */}
          <svg viewBox="0 0 100 100" className="absolute -inset-5 size-[calc(100%+2.5rem)] -rotate-90" aria-hidden>
            <circle cx="50" cy="50" r="48" fill="none" stroke="var(--rule)" strokeWidth="1.2" />
            <circle
              cx="50"
              cy="50"
              r="48"
              fill="none"
              stroke="var(--pen-blue)"
              strokeWidth="1.6"
              strokeLinecap="round"
              pathLength={1}
              strokeDasharray="1"
              strokeDashoffset={1 - progress}
              style={{ transition: "stroke-dashoffset 250ms linear" }}
            />
          </svg>
          <div className="relative rounded-3xl border-2 border-ink bg-paper-light p-5 shadow-[6px_6px_0_var(--ink)]">
            <AnimatePresence mode="popLayout">
              {url ? (
                <motion.div
                  key={url}
                  initial={{ rotateY: 90, opacity: 0 }}
                  animate={{ rotateY: 0, opacity: 1 }}
                  exit={{ rotateY: -90, opacity: 0 }}
                  transition={{ duration: 0.35 }}
                >
                  <QRCodeSVG value={url} size={300} level="M" bgColor="transparent" fgColor="#1f1a14" className="size-[min(68vw,300px)]" />
                </motion.div>
              ) : (
                <div className="flex size-[min(68vw,300px)] items-center justify-center">
                  <CircleNotch size={40} className="animate-spin text-ink-3" />
                </div>
              )}
            </AnimatePresence>
          </div>
        </div>
        <p className="mt-8 font-mono text-sm text-ink-3">
          new code in {Math.ceil(remaining / 1000)}s · the lab stays open while this screen is open
        </p>
        {awake === "on" && (
          <p className="mt-1 flex items-center gap-1.5 text-xs text-moss">
            <Lightbulb weight="fill" /> screen stays on while the lab is open
          </p>
        )}

        <div className="mt-6 flex gap-3">
          <Link href={back} className={buttonVariants({ variant: "outline" })}>
            <ArrowLeft weight="bold" /> Ledger
          </Link>
          <form action={closeLab}>
            <input type="hidden" name="sessionId" value={id} />
            <input type="hidden" name="back" value={back} />
            {toCheck > 0 && !confirmEnd ? (
              <Button type="button" variant="destructive" onClick={() => setConfirmEnd(true)}>
                <Stop weight="fill" /> End lab
              </Button>
            ) : (
              <Button type="submit" variant="destructive">
                <Stop weight="fill" /> {confirmEnd ? `${toCheck} unchecked — end anyway` : "End lab"}
              </Button>
            )}
          </form>
        </div>
        {toCheck > 0 && (
          <Link
            href={back}
            className="mt-4 inline-flex items-center gap-2 rounded-full border-2 border-ink bg-marker px-4 py-1.5 text-sm font-semibold"
          >
            <Eye weight="duotone" /> {toCheck} {toCheck === 1 ? "mark needs" : "marks need"} your check: review in the ledger
          </Link>
        )}
      </section>

      <section aria-label="Who's in" className="rounded-3xl border-2 border-ink bg-paper-light shadow-[5px_5px_0_var(--ink)]">
        <header className="flex items-end justify-between border-b-2 border-ink px-6 py-4">
          <h2 className="font-display text-2xl font-semibold">Who&apos;s in</h2>
          <p className="font-display text-3xl font-semibold">
            <motion.span
              key={present}
              initial={{ scale: 1.6, color: "var(--moss)" }}
              animate={{ scale: 1, color: "var(--ink)" }}
              className="inline-block"
            >
              {present}
            </motion.span>
            <span className="text-lg text-ink-3"> / {roster.length}</span>
          </p>
        </header>
        <ul className="grid max-h-[62vh] gap-px overflow-y-auto bg-rule sm:grid-cols-2" data-lenis-prevent>
          {roster.map((r) => (
            <motion.li
              key={r.id}
              layout
              className={cn(
                "flex items-center gap-3 bg-paper-light px-4 py-2.5",
                !r.present && "opacity-50",
                (r.record?.status === "NEEDS_REVIEW" || r.test?.status === "NEEDS_REVIEW") &&
                  "shadow-[inset_0_0_0_999px_color-mix(in_oklab,var(--marker)_45%,transparent)]",
              )}
              animate={r.present ? { backgroundColor: ["#e6efd9", "#faf5ea"] } : {}}
              transition={{ duration: 1.2 }}
            >
              <span
                className={cn(
                  "flex size-7 shrink-0 items-center justify-center rounded-full border-2",
                  r.present ? "border-moss bg-moss text-primary-foreground" : "border-dashed border-ink-3",
                )}
              >
                {r.present && <CheckCircle weight="fill" />}
              </span>
              <span className="min-w-0 flex-1">
                <span className="block truncate text-sm font-semibold">{r.name}</span>
                <span className="block font-mono text-[11px] text-ink-3">{r.usn}</span>
              </span>
              <SheetBadge label="Rec" s={r.record} />
              <SheetBadge label="Test" s={r.test} />
            </motion.li>
          ))}
        </ul>
      </section>
    </main>
  );
}

function SheetBadge({ label, s }: { label: string; s: SheetInfo }) {
  if (!s)
    return (
      <span className="inline-flex items-center gap-1 rounded-md border border-dashed border-ink-3 px-1.5 py-0.5 text-[10px] text-ink-3">
        <Camera /> {label}
      </span>
    );
  const map = {
    PROCESSING: { cls: "border-ink-3 text-ink-2", Icon: CircleNotch, text: "…" },
    ACCEPTED: { cls: "border-moss bg-moss/15 text-moss", Icon: CheckCircle, text: String(s.readMark ?? "") },
    NEEDS_REVIEW: { cls: "border-ink bg-marker text-ink", Icon: Eye, text: "check" },
    REJECTED: { cls: "border-redpen bg-redpen/10 text-redpen", Icon: XCircle, text: "!" },
  }[s.status];
  return (
    <span
      title={s.reason ?? undefined}
      className={cn("inline-flex items-center gap-1 rounded-md border px-1.5 py-0.5 text-[10px] font-semibold", map.cls)}
    >
      <map.Icon weight="bold" className={s.status === "PROCESSING" ? "animate-spin" : ""} /> {label} {map.text}
    </span>
  );
}

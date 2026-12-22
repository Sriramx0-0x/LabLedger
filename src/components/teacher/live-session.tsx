"use client";
/**
 * The teacher's QR screen: meant for the lab projector or monitor.
 * - the QR changes every 60 s (src/lib/qr-token.ts) so a forwarded photo goes stale;
 *   the screen polls, so the new code just appears. End lab stops every code.
 * - live roster fills as students scan and their sheets are read (polled)
 * - Screen Wake Lock keeps the display awake while the lab is open, so the
 *   QR stays visible on the projector
 */
import { ArrowLeft, Camera, CheckCircle, CircleNotch, Eye, Lightbulb, Stop, XCircle } from "@phosphor-icons/react";
import { AnimatePresence, motion } from "framer-motion";
import Link from "next/link";
import { QRCodeSVG } from "qrcode.react";
import { useEffect, useRef, useState } from "react";
import { closeLab } from "@/app/actions/teacher";
import { Button, buttonVariants } from "@/components/ui/button";
import { pulse } from "@/lib/appearance";
import { useWakeLock } from "@/lib/device";
import { cn } from "@/lib/utils";

type SheetInfo = {
  kind: string;
  status: "PROCESSING" | "ACCEPTED" | "NEEDS_REVIEW" | "REJECTED";
  readMark: number | null;
  reason: string | null;
} | null;
type RosterRow = { id: string; usn: string; name: string; present: boolean; scannedAt: string | null; record: SheetInfo; test: SheetInfo };
type Live = { status: "OPEN"; token: string; changesInMs: number; roster: RosterRow[] } | { status: "CLOSED" };

const POLL_MS = 3000;

export function LiveSession({
  id,
  labNumber,
  subject,
  group,
  back,
  initiallyOpen,
}: {
  id: string;
  labNumber: number;
  subject: string;
  group: string;
  back: string;
  initiallyOpen: boolean;
}) {
  const [live, setLive] = useState<Live | null>(null);
  const [origin, setOrigin] = useState("");
  const [changesAt, setChangesAt] = useState<number | null>(null);

  useEffect(() => setOrigin(window.location.origin), []);

  useEffect(() => {
    let alive = true;
    let timer: ReturnType<typeof setTimeout>;
    const poll = async () => {
      try {
        const res = await fetch(`/api/sessions/${id}/live`, { cache: "no-store" });
        if (res.ok && alive) {
          const d = (await res.json()) as Live;
          setLive(d);
          if (d.status === "OPEN") setChangesAt(Date.now() + d.changesInMs); // local clock, server's interval
        }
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

  const roster = live?.status === "OPEN" ? live.roster : [];
  const present = roster.filter((r) => r.present).length;
  const toCheck = roster.filter((r) => r.record?.status === "NEEDS_REVIEW" || r.test?.status === "NEEDS_REVIEW").length;
  const [confirmEnd, setConfirmEnd] = useState(false);
  const url = live?.status === "OPEN" && origin ? `${origin}/scan/${id}?t=${live.token}` : "";
  const awake = useWakeLock(live?.status === "OPEN");

  // Backdrop pulses: a blue wave from the QR card when the code rotates, a green
  // halo round the roster when someone checks in. Not on first load.
  const qrCard = useRef<HTMLDivElement>(null);
  const rosterCard = useRef<HTMLElement>(null);
  const lastUrl = useRef("");
  const lastPresent = useRef<number | null>(null);
  useEffect(() => {
    if (!url) return;
    if (lastUrl.current && lastUrl.current !== url) pulse(qrCard.current, "qr");
    lastUrl.current = url;
  }, [url]);
  const isOpen = live?.status === "OPEN";
  useEffect(() => {
    if (!isOpen) return;
    if (lastPresent.current !== null && present > lastPresent.current) pulse(rosterCard.current, "checkin");
    lastPresent.current = present;
  }, [present, isOpen]);

  if (live?.status === "CLOSED") {
    return (
      <main className="relative mx-auto flex min-h-dvh max-w-lg flex-col items-center justify-center px-4 text-center">
        <h1 className="gilt text-4xl font-bold">Lab {labNumber} has ended</h1>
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
        <p className="text-lg font-semibold text-ink-2">Scan to check in to</p>
        <h1 className="gilt text-[clamp(3rem,2rem+4vw,6rem)] leading-none font-bold">Lab {labNumber}</h1>
        <p className="mt-2 text-ink-2">
          {subject}, {group}
        </p>

        <div className="relative mt-8">
          <div ref={qrCard} className="relative rounded-3xl border border-ink/15 bg-[var(--qr-paper)] p-5 shadow-card">
            <AnimatePresence mode="popLayout">
              {url ? (
                <motion.div
                  key={url}
                  initial={{ rotateY: 90, opacity: 0 }}
                  animate={{ rotateY: 0, opacity: 1 }}
                  exit={{ rotateY: -90, opacity: 0 }}
                  transition={{ duration: 0.35 }}
                >
                  <QRCodeSVG
                    value={url}
                    size={300}
                    level="M"
                    bgColor="transparent"
                    fgColor="var(--qr-ink)"
                    className="size-[min(68vw,300px)]"
                  />
                </motion.div>
              ) : (
                <div className="flex size-[min(68vw,300px)] items-center justify-center">
                  <CircleNotch size={40} className="animate-spin text-ink-3" />
                </div>
              )}
            </AnimatePresence>
          </div>
        </div>
        <p className="mt-8 text-sm text-ink-3">
          The code changes every minute, so a photo of it can't be forwarded for later. {changesAt && <NextCodeIn at={changesAt} />}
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
            className="mt-4 inline-flex items-center gap-2 rounded-full border border-ink/15 bg-marker px-4 py-1.5 text-sm font-semibold"
          >
            <Eye weight="duotone" /> {toCheck} {toCheck === 1 ? "mark needs" : "marks need"} your check: review in the ledger
          </Link>
        )}
      </section>

      <section ref={rosterCard} aria-label="Who's in" className="rounded-3xl border border-ink/15 bg-paper-light shadow-card">
        <header className="flex items-end justify-between border-b border-ink/15 px-6 py-4">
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
              animate={
                r.present ? { backgroundColor: ["color-mix(in oklab, var(--moss) 18%, var(--paper-light))", "var(--paper-light)"] } : {}
              }
              transition={{ duration: 1.2 }}
            >
              <span
                className={cn(
                  "flex size-7 shrink-0 items-center justify-center rounded-full border",
                  r.present ? "border-moss bg-moss text-primary-foreground" : "border-dashed border-ink-3",
                )}
              >
                {r.present && <CheckCircle weight="fill" />}
              </span>
              <span className="min-w-0 flex-1">
                <span className="block truncate text-sm font-semibold">{r.name}</span>
                <span className="block type-usn text-[11px] text-ink-3">{r.usn}</span>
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
    NEEDS_REVIEW: { cls: "border-ink/15 bg-marker text-ink", Icon: Eye, text: "check" },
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

/** "New code in 34 s": ticks locally between polls. Marked volatile so screenshots mask it. */
function NextCodeIn({ at }: { at: number }) {
  const [now, setNow] = useState(() => Date.now());
  useEffect(() => {
    const t = setInterval(() => setNow(Date.now()), 1000);
    return () => clearInterval(t);
  }, []);
  const s = Math.max(0, Math.ceil((at - now) / 1000));
  return (
    <span data-volatile className="whitespace-nowrap font-mono tabular-nums">
      New code in {s} s
    </span>
  );
}

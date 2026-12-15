"use client";
/**
 * Student's phone view after scanning the lab QR:
 *   ✓ attendance confirmed → photograph record → photograph test paper → done.
 * Locks the moment the teacher's QR screen goes away.
 */
import { Camera, CheckCircle, CircleNotch, Exam, Hourglass, LockSimple, Notebook, WarningCircle } from "@phosphor-icons/react";
import { AnimatePresence, motion } from "framer-motion";
import Link from "next/link";
import { useEffect, useRef, useState } from "react";
import { buttonVariants } from "@/components/ui/button";
import { pulse } from "@/lib/appearance";
import { haptic } from "@/lib/device";
import { cn } from "@/lib/utils";
import { CameraCapture } from "./camera-capture";

type Kind = "RECORD" | "TEST";
type SheetState = { status: "PROCESSING" | "ACCEPTED" | "NEEDS_REVIEW" | "REJECTED"; mark: number | null; reason: string | null } | null;

const SLOTS: { kind: Kind; title: string; hint: string; Icon: typeof Notebook }[] = [
  { kind: "RECORD", title: "Lab record", hint: "The page for today's program, signed and graded", Icon: Notebook },
  { kind: "TEST", title: "Test paper", hint: "Your graded test sheet for this lab", Icon: Exam },
];

export function ScanClient({
  sessionId,
  labNumber,
  subject,
  maxMark,
  studentName,
  scannedAt,
  initial,
}: {
  sessionId: string;
  labNumber: number;
  subject: string;
  maxMark: number;
  studentName: string;
  scannedAt: string | null;
  initial: Record<Kind, SheetState>;
}) {
  const [sheets, setSheets] = useState(initial);
  const [camera, setCamera] = useState<Kind | null>(null);
  const [locked, setLocked] = useState(false);

  useEffect(() => {
    let alive = true;
    const check = async () => {
      try {
        const r = await fetch(`/api/scan/${sessionId}/status`, { cache: "no-store" });
        const d = (await r.json()) as { live: boolean };
        if (alive && !d.live) setLocked(true);
      } catch {
        /* offline blip */
      }
    };
    const t = setInterval(check, 3000);
    return () => {
      alive = false;
      clearInterval(t);
    };
  }, [sessionId]);

  useEffect(() => {
    if (locked) {
      setCamera(null);
      haptic("warn");
    }
  }, [locked]);

  // attendance just marked: a confirming buzz (phones allow it because the student tapped to get here)
  useEffect(() => haptic("success"), []);

  // ...and a green halo in the backdrop round the "you're in" card, once it has sprung into place.
  const inCard = useRef<HTMLElement>(null);
  useEffect(() => {
    const t = window.setTimeout(() => pulse(inCard.current, "checkin"), 450);
    return () => window.clearTimeout(t);
  }, []);

  async function upload(kind: Kind, blob: Blob) {
    setCamera(null);
    setSheets((s) => ({ ...s, [kind]: { status: "PROCESSING", mark: null, reason: null } }));
    const fd = new FormData();
    fd.set("kind", kind);
    fd.set("image", blob, `${kind.toLowerCase()}.jpg`);
    try {
      const res = await fetch(`/api/scan/${sessionId}/sheet`, { method: "POST", body: fd });
      const d = (await res.json()) as {
        status?: "ACCEPTED" | "NEEDS_REVIEW" | "REJECTED";
        mark?: number;
        reason?: string;
        error?: string;
        locked?: boolean;
      };
      if (d.locked) setLocked(true);
      setSheets((s) => ({
        ...s,
        [kind]:
          d.status === "ACCEPTED"
            ? { status: "ACCEPTED", mark: d.mark ?? null, reason: null }
            : d.status === "NEEDS_REVIEW"
              ? { status: "NEEDS_REVIEW", mark: null, reason: d.reason ?? null }
              : { status: "REJECTED", mark: null, reason: d.reason ?? d.error ?? "Try again." },
      }));
      // a different buzz for each outcome, so you know without looking
      haptic(d.status === "ACCEPTED" ? "success" : d.status === "NEEDS_REVIEW" ? "warn" : "error");
    } catch {
      haptic("error");
      setSheets((s) => ({ ...s, [kind]: { status: "REJECTED", mark: null, reason: "No connection. Try again." } }));
    }
  }

  const done = SLOTS.every((s) => sheets[s.kind]?.status === "ACCEPTED" || sheets[s.kind]?.status === "NEEDS_REVIEW");

  return (
    <main className="relative mx-auto flex min-h-dvh w-full max-w-md flex-col px-4 pb-10 pt-24">
      <motion.section
        ref={inCard}
        initial={{ scale: 0.85, opacity: 0 }}
        animate={{ scale: 1, opacity: 1 }}
        transition={{ type: "spring", stiffness: 220, damping: 14 }}
        className="relative rounded-3xl border border-ink/15 bg-moss p-6 text-primary-foreground shadow-card"
      >
        <CheckCircle size={44} weight="fill" className="text-marker" />
        <h1 className="mt-2 text-3xl leading-tight font-bold sm:text-4xl">You&apos;re marked present for Lab {labNumber}</h1>
        <p className="mt-1 font-semibold text-primary-foreground">{studentName}</p>
        <p className="mt-1 text-sm text-primary-foreground/80">
          {subject}
          {scannedAt && `, at ${new Date(scannedAt).toLocaleTimeString("en-IN", { hour: "2-digit", minute: "2-digit" })}`}
        </p>
      </motion.section>

      <h2 className="mt-10 font-display text-2xl font-semibold">Now, two photos</h2>
      <p className="text-sm text-ink-2">Use the camera here. The lab number and mark must be clear, and overwritten marks are rejected.</p>

      <ol className="mt-5 space-y-4">
        {SLOTS.map((slot, i) => {
          const s = sheets[slot.kind];
          return (
            <motion.li
              key={slot.kind}
              initial={{ opacity: 0, y: 20 }}
              animate={{ opacity: 1, y: 0 }}
              transition={{ delay: 0.3 + i * 0.1, type: "spring", stiffness: 260, damping: 24 }}
              className={cn(
                "rounded-2xl border border-ink/15 bg-paper-light p-4 shadow-card",
                s?.status === "ACCEPTED" && "bg-[color-mix(in_oklab,var(--moss)_12%,var(--paper-light))]",
                s?.status === "REJECTED" && "bg-[color-mix(in_oklab,var(--pen-red)_8%,var(--paper-light))]",
              )}
            >
              <div className="flex items-center gap-3">
                <span className="flex size-12 shrink-0 items-center justify-center rounded-xl border border-ink/15 bg-paper">
                  <slot.Icon size={26} weight="duotone" className="text-pen" />
                </span>
                <div className="min-w-0 flex-1">
                  <p className="font-semibold">{slot.title}</p>
                  <p className="text-xs text-ink-3">{slot.hint}</p>
                </div>
                <AnimatePresence mode="wait">
                  {s?.status === "ACCEPTED" ? (
                    <motion.span
                      key="ok"
                      initial={{ scale: 0 }}
                      animate={{ scale: 1 }}
                      transition={{ type: "spring", stiffness: 400, damping: 12 }}
                      className="text-right"
                    >
                      <span className="block font-display text-3xl font-semibold leading-none text-moss">{s.mark}</span>
                      <span className="text-[11px] text-ink-3">/ {maxMark}</span>
                    </motion.span>
                  ) : s?.status === "PROCESSING" ? (
                    <motion.span
                      key="wait"
                      initial={{ opacity: 0 }}
                      animate={{ opacity: 1 }}
                      className="flex items-center gap-1.5 text-sm text-ink-2"
                    >
                      <CircleNotch className="animate-spin" /> reading…
                    </motion.span>
                  ) : null}
                </AnimatePresence>
              </div>
              {s?.status === "REJECTED" && (
                <motion.p
                  initial={{ opacity: 0, x: -8 }}
                  animate={{ opacity: 1, x: [0, -5, 5, 0] }}
                  className="mt-3 flex gap-2 text-sm font-medium text-redpen"
                  role="alert"
                >
                  <WarningCircle size={18} weight="fill" className="mt-0.5 shrink-0" /> {s.reason}
                </motion.p>
              )}
              {s?.status === "NEEDS_REVIEW" && (
                <motion.p
                  initial={{ opacity: 0, y: -4 }}
                  animate={{ opacity: 1, y: 0 }}
                  className="mt-3 flex gap-2 rounded-lg bg-marker/40 px-3 py-2 text-sm font-medium text-ink"
                  role="status"
                >
                  <Hourglass size={18} weight="duotone" className="mt-0.5 shrink-0 text-amber" /> With your teacher for a quick check.
                  Nothing more to do.
                </motion.p>
              )}
              {s?.status !== "ACCEPTED" && s?.status !== "PROCESSING" && s?.status !== "NEEDS_REVIEW" && (
                <button
                  type="button"
                  disabled={locked}
                  onClick={() => setCamera(slot.kind)}
                  className={cn(buttonVariants({ size: "lg", variant: s?.status === "REJECTED" ? "outline" : "default" }), "mt-4 w-full")}
                >
                  <Camera weight="bold" /> {s?.status === "REJECTED" ? "Retake photo" : "Open camera"}
                </button>
              )}
            </motion.li>
          );
        })}
      </ol>

      <AnimatePresence>
        {done && (
          <motion.p
            initial={{ opacity: 0, y: 10 }}
            animate={{ opacity: 1, y: 0 }}
            className="mt-8 text-center text-lg font-semibold text-moss"
          >
            Both sheets are in. You can put your phone away.
          </motion.p>
        )}
      </AnimatePresence>

      <AnimatePresence>
        {camera && !locked && (
          <CameraCapture
            key={camera}
            title={SLOTS.find((s) => s.kind === camera)?.title ?? "Photo"}
            onClose={() => setCamera(null)}
            onCapture={(b) => void upload(camera, b)}
          />
        )}
      </AnimatePresence>

      <AnimatePresence>
        {locked && (
          <motion.div
            className="fixed inset-0 z-[80] flex items-end justify-center bg-ink/40 p-4 backdrop-blur-[2px] sm:items-center"
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
          >
            <motion.div
              role="alertdialog"
              aria-modal
              aria-labelledby="locked-title"
              data-open
              initial={{ y: 80, scale: 0.9 }}
              animate={{ y: 0, scale: 1 }}
              transition={{ type: "spring", stiffness: 260, damping: 20 }}
              className="w-full max-w-sm rounded-3xl border border-ink/15 bg-paper-light p-7 text-center shadow-card"
            >
              <LockSimple size={44} weight="duotone" className="mx-auto text-redpen" />
              <h2 id="locked-title" className="mt-3 font-display text-3xl font-semibold">
                Lab {labNumber} is closed
              </h2>
              <p className="mt-2 text-ink-2">Your teacher closed the QR screen, so nothing more can be submitted for this lab.</p>
              <Link href="/student" className={cn(buttonVariants({ size: "lg" }), "mt-6 w-full")}>
                See my marks
              </Link>
            </motion.div>
          </motion.div>
        )}
      </AnimatePresence>
    </main>
  );
}

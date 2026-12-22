"use client";
/**
 * Student shortcuts next to the calendar:
 *  - Scan lab QR: in-app scanner (Barcode Detection API); only shown where the browser supports it
 *  - Lab reminders: opt-in notifications (Notifications API) while LabLedger is open, even in a
 *    background tab: when your batch's lab opens, and an hour before your next lab
 */
import { Bell, BellSlash, QrCode } from "@phosphor-icons/react";
import { motion, type Variants } from "framer-motion";
import { useCallback, useEffect, useState } from "react";
import { toast } from "sonner";
import { askToNotify, haptic, type NotifyState, notify, notifyState, qrDetector } from "@/lib/device";
import { QrScanner } from "./qr-scanner";

const PREF = "ll-reminders";
const POLL_MS = 30_000;
const LEAD_MS = 60 * 60_000; // remind an hour before

export type Upcoming = { labNumber: number; subject: string; startsAt: string } | null;

export function LabTools({ upcoming }: { upcoming: Upcoming }) {
  const [canScan, setCanScan] = useState(false);
  const [scanning, setScanning] = useState(false);
  const [perm, setPerm] = useState<NotifyState>("unsupported");
  const [on, setOn] = useState(false);

  useEffect(() => {
    void qrDetector().then((d) => setCanScan(!!d));
    const p = notifyState();
    setPerm(p);
    setOn(p === "granted" && localStorage.getItem(PREF) === "1");
  }, []);

  const toggle = useCallback(async () => {
    haptic("tap");
    if (perm === "denied") {
      // the browser won't ask again once blocked; only the person can unblock it
      toast.info("Notifications are blocked for LabLedger", {
        description: "Allow them in your browser's site settings (the icon left of the address), then tap here again.",
      });
      return;
    }
    if (on) {
      localStorage.setItem(PREF, "0");
      return setOn(false);
    }
    const p = perm === "granted" ? "granted" : await askToNotify();
    setPerm(p);
    if (p === "granted") {
      localStorage.setItem(PREF, "1");
      setOn(true);
      void notify("Lab reminders are on", "We'll tell you when your lab opens, and an hour before your next one.", "/student", "ll-on");
    }
  }, [on, perm]);

  // lab opens → notify once per session
  useEffect(() => {
    if (!on) return;
    let alive = true;
    let timer: ReturnType<typeof setTimeout>;
    const check = async () => {
      try {
        const r = await fetch("/api/student/live", { cache: "no-store" });
        if (r.ok) {
          const { lab } = (await r.json()) as { lab: { sessionId: string; labNumber: number; subject: string } | null };
          const key = lab && `ll-open-${lab.sessionId}`;
          if (alive && lab && key && !localStorage.getItem(key)) {
            localStorage.setItem(key, "1");
            void notify(`Lab ${lab.labNumber} is open`, `${lab.subject}: scan the QR on the lab screen to sign in.`, "/student", key);
          }
        }
      } catch {
        /* offline: try again next time */
      }
      if (alive) timer = setTimeout(check, POLL_MS);
    };
    void check();
    return () => {
      alive = false;
      clearTimeout(timer);
    };
  }, [on]);

  // an hour before the next planned lab
  useEffect(() => {
    if (!on || !upcoming) return;
    const at = new Date(upcoming.startsAt).getTime() - LEAD_MS;
    const key = `ll-soon-${upcoming.startsAt}-${upcoming.labNumber}`;
    const wait = at - Date.now();
    if (localStorage.getItem(key) || wait > 24 * 3_600_000 || wait < -LEAD_MS) return;
    const t = setTimeout(
      () => {
        localStorage.setItem(key, "1");
        void notify(`Lab ${upcoming.labNumber} in an hour`, `${upcoming.subject}. Bring your record book.`, "/student", key);
      },
      Math.max(0, wait),
    );
    return () => clearTimeout(t);
  }, [on, upcoming]);

  return (
    <>
      {canScan && (
        <motion.button
          type="button"
          onClick={() => {
            haptic("tap");
            setScanning(true);
          }}
          initial="rest"
          whileHover="hover"
          whileTap="tap"
          variants={LIFT}
          className={TOOL}
        >
          <span aria-hidden className="flex size-12 items-center justify-center rounded-md border border-ink/15 bg-marker">
            <motion.span variants={PULSE} className="flex">
              <QrCode weight="bold" size={26} />
            </motion.span>
          </span>
          <span className="text-left leading-tight">
            <span className="block text-sm font-semibold">Scan lab QR</span>
            <span className="block text-xs text-ink-3">sign in to today&apos;s lab</span>
          </span>
        </motion.button>
      )}
      {perm !== "unsupported" && (
        <motion.button
          type="button"
          onClick={() => void toggle()}
          aria-pressed={on}
          aria-describedby={perm === "denied" ? "reminders-blocked" : undefined}
          initial="rest"
          whileHover="hover"
          whileTap="tap"
          variants={LIFT}
          className={TOOL}
        >
          <span
            aria-hidden
            className={`flex size-12 items-center justify-center rounded-md border border-ink/15 ${on ? "bg-pen text-primary-foreground" : "bg-paper"}`}
          >
            <motion.span variants={RING} className="flex origin-top">
              {on ? <Bell weight="fill" size={24} /> : <BellSlash weight="bold" size={24} />}
            </motion.span>
          </span>
          <span className="text-left leading-tight">
            <span className="block text-sm font-semibold">Lab reminders</span>
            <span id="reminders-blocked" className="block text-xs text-ink-3">
              {perm === "denied" ? "blocked in browser settings" : on ? "on" : "off"}
            </span>
          </span>
        </motion.button>
      )}
      {scanning && <QrScanner onClose={() => setScanning(false)} />}
    </>
  );
}

const TOOL = "group flex cursor-pointer items-center gap-3 rounded-2xl border border-ink/15 bg-paper-light py-2 pl-2 pr-4 shadow-card";

/** The same lift and tilt as the calendar button beside it, so the three feel like one set. */
const LIFT: Variants = { rest: { y: 0, rotate: 0 }, hover: { y: -3, rotate: -1.5 }, tap: { scale: 0.96 } };
/** The bell swings from its top, like a real one being rung. */
const RING: Variants = {
  rest: { rotate: 0 },
  hover: { rotate: [0, -16, 13, -9, 6, -3, 0], transition: { duration: 0.7, ease: "easeOut" } },
};
/** The QR icon gives a small "scan" pulse. */
const PULSE: Variants = { rest: { scale: 1 }, hover: { scale: [1, 1.14, 1], transition: { duration: 0.45 } } };

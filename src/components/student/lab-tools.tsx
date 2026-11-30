"use client";
/**
 * Student shortcuts next to the calendar:
 *  - Scan lab QR: in-app scanner (Barcode Detection API); only shown where the browser supports it
 *  - Lab reminders: opt-in notifications (Notifications API) while LabLedger is open, even in a
 *    background tab: when your batch's lab opens, and an hour before your next lab
 */
import { Bell, BellSlash, QrCode } from "@phosphor-icons/react";
import { motion } from "framer-motion";
import { useCallback, useEffect, useState } from "react";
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
          whileHover={{ y: -3, rotate: 1.5 }}
          whileTap={{ scale: 0.96 }}
          className={TOOL}
        >
          <span aria-hidden className="flex size-12 items-center justify-center rounded-md border-2 border-ink bg-marker">
            <QrCode weight="bold" size={26} />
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
          disabled={perm === "denied"}
          whileHover={perm === "denied" ? undefined : { y: -3, rotate: -1 }}
          whileTap={{ scale: 0.96 }}
          className={`${TOOL} disabled:cursor-not-allowed disabled:opacity-70`}
        >
          <span
            aria-hidden
            className={`flex size-12 items-center justify-center rounded-md border-2 border-ink ${on ? "bg-pen text-primary-foreground" : "bg-paper"}`}
          >
            {on ? <Bell weight="fill" size={24} /> : <BellSlash weight="bold" size={24} />}
          </span>
          <span className="text-left leading-tight">
            <span className="block text-sm font-semibold">Lab reminders</span>
            <span className="block text-xs text-ink-3">{perm === "denied" ? "blocked in browser settings" : on ? "on" : "off"}</span>
          </span>
        </motion.button>
      )}
      {scanning && <QrScanner onClose={() => setScanning(false)} />}
    </>
  );
}

const TOOL =
  "group flex cursor-pointer items-center gap-3 rounded-2xl border-2 border-ink bg-paper-light py-2 pl-2 pr-4 shadow-[3px_3px_0_var(--ink)]";

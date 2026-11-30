"use client";
/**
 * Free built-in browser APIs LabLedger uses (no keys, no services):
 *
 *   Vibration API      haptic()        short buzz patterns for success / warning / error
 *   Screen Wake Lock   useWakeLock()   keeps the teacher's QR screen from sleeping
 *   Notifications      notify()…       lab-open and lab-reminder notifications
 *   Barcode Detection  qrDetector()    reads the lab QR straight from the camera
 *
 * Every helper checks for support first and quietly does nothing where the
 * browser doesn't have the API (e.g. iPhone Safari has no vibration or barcode
 * detection), so the site works everywhere and these are only extras.
 * See docs/browser-apis/README.md.
 */
import { useEffect, useState } from "react";

/* ------------------------------------------------------------------ vibration */

const PATTERNS = {
  tap: 12,
  success: [20, 40, 20],
  warn: [30, 60, 30, 60, 30],
  error: [120, 60, 120],
} as const;

/** A short buzz on phones that support it. Browsers only allow it after the person has tapped the page. */
export function haptic(kind: keyof typeof PATTERNS) {
  try {
    if (typeof navigator !== "undefined" && "vibrate" in navigator) navigator.vibrate(PATTERNS[kind] as number | number[]);
  } catch {
    /* not allowed yet (no tap on the page so far): skip */
  }
}

/* ------------------------------------------------------------------ wake lock */

export type WakeState = "unsupported" | "off" | "on";

/**
 * Keep the screen awake while `active`. The browser drops the lock whenever the
 * tab is hidden, so it is taken again each time the page becomes visible.
 */
export function useWakeLock(active: boolean): WakeState {
  const [state, setState] = useState<WakeState>("off");
  useEffect(() => {
    if (!("wakeLock" in navigator)) {
      setState("unsupported");
      return;
    }
    if (!active) {
      setState("off");
      return;
    }
    let lock: WakeLockSentinel | null = null;
    let dead = false;
    const take = async () => {
      if (document.visibilityState !== "visible" || lock) return;
      try {
        lock = await navigator.wakeLock.request("screen");
        if (dead) {
          void lock.release();
          return;
        }
        setState("on");
        lock.addEventListener("release", () => {
          lock = null;
          if (!dead) setState("off");
        });
      } catch {
        setState("off"); // e.g. battery saver refused it
      }
    };
    const onVisible = () => void take();
    void take();
    document.addEventListener("visibilitychange", onVisible);
    return () => {
      dead = true;
      document.removeEventListener("visibilitychange", onVisible);
      void lock?.release();
    };
  }, [active]);
  return state;
}

/* ------------------------------------------------------------------ notifications */

export type NotifyState = "unsupported" | "default" | "granted" | "denied";

export function notifyState(): NotifyState {
  if (typeof window === "undefined" || !("Notification" in window) || !window.isSecureContext) return "unsupported";
  return Notification.permission;
}

let worker: Promise<ServiceWorkerRegistration | null> | null = null;
/** A tiny service worker (public/sw.js) that only shows notifications; it caches nothing. */
function registration() {
  if (!worker) {
    worker =
      "serviceWorker" in navigator
        ? navigator.serviceWorker
            .register("/sw.js", { scope: "/" })
            .then(() => navigator.serviceWorker.ready)
            .catch(() => null)
        : Promise.resolve(null);
  }
  return worker;
}

export async function askToNotify(): Promise<NotifyState> {
  if (notifyState() === "unsupported") return "unsupported";
  const p = await Notification.requestPermission();
  if (p === "granted") await registration();
  return p;
}

/**
 * Show a notification. Android Chrome only allows them through a service worker,
 * so that's tried first; desktop browsers can fall back to `new Notification`.
 */
export async function notify(title: string, body: string, url = "/student", tag?: string) {
  if (notifyState() !== "granted") return false;
  const opts: NotificationOptions = { body, tag, icon: "/brand/nie-logo.png", badge: "/brand/nie-logo.png", data: { url } };
  const reg = await registration();
  if (reg) {
    await reg.showNotification(title, opts);
    return true;
  }
  try {
    const n = new Notification(title, opts);
    n.onclick = () => {
      window.focus();
      window.location.assign(url);
    };
    return true;
  } catch {
    return false;
  }
}

/* ------------------------------------------------------------------ barcode detection */

type Detector = { detect(source: CanvasImageSource): Promise<{ rawValue: string }[]> };
type DetectorCtor = { new (o: { formats: string[] }): Detector; getSupportedFormats(): Promise<string[]> };

/** A QR-code reader, or null where the browser has no Barcode Detection API (or no QR support). */
export async function qrDetector(): Promise<Detector | null> {
  const Ctor = (globalThis as { BarcodeDetector?: DetectorCtor }).BarcodeDetector;
  if (!Ctor) return null;
  try {
    const formats = await Ctor.getSupportedFormats();
    return formats.includes("qr_code") ? new Ctor({ formats: ["qr_code"] }) : null;
  } catch {
    return null;
  }
}

/** Only LabLedger lab QR codes are followed: same site, /scan/<session>. Anything else is ignored. */
export function labScanUrl(raw: string): string | null {
  try {
    const u = new URL(raw, window.location.origin);
    if (u.origin !== window.location.origin || !/^\/scan\/[\w-]+$/.test(u.pathname)) return null;
    return u.pathname + u.search;
  } catch {
    return null;
  }
}

"use client";
/**
 * Page turn between routes, with a real paper bend, in one continuous motion:
 *
 *  click ─▶ the corner lifts (compositor-only, never stalls)
 *        ─▶ the page content is photographed while the real page stays live
 *        ─▶ router.push: the next page loads in the background; the live page
 *           stays on screen (doodles still gliding) with the corner held up
 *  the new page commits ─▶ before the browser paints it, the old page is
 *           composed (doodles exactly where they are now) and laid on top
 *        ─▶ the turn plays straight away and reveals the fully loaded page.
 *
 * There is never a frozen picture on screen while something is loading.
 * Form submits that navigate are photographed in the background the same way.
 * Back/forward and anything not photographed in time simply appear.
 * Reduced motion: no effect at all.
 */
import { MotionConfig, MotionGlobalConfig, useReducedMotion } from "framer-motion";
import { usePathname, useRouter } from "next/navigation";
import { type ReactNode, useCallback, useEffect, useLayoutEffect, useRef, useState } from "react";
import { turn, warmEngine } from "./page-curl/curl-engine";
import { CurlOverlay } from "./page-curl/curl-overlay";
import { type ContentShot, captureContent, composeScreen, type Snapshot, warmSnapshot } from "./page-curl/snapshot";

// Set before any component mounts so first-load animations are skipped too.
if (typeof window !== "undefined" && window.matchMedia("(prefers-reduced-motion: reduce)").matches) {
  MotionGlobalConfig.skipAnimations = true;
}

const CAPTURE_BUDGET_MS = 1600;
const NAV_TIMEOUT_MS = 8000;

function withTimeout<T>(p: Promise<T>, ms: number) {
  return Promise.race([p, new Promise<null>((r) => setTimeout(() => r(null), ms))]);
}

type Pending = { from: string; shot: ContentShot | null; ready: Promise<ContentShot | null> };

export function PageTurn({ children }: { children: ReactNode }) {
  const pathname = usePathname();
  const router = useRouter();
  const reduced = useReducedMotion();
  const content = useRef<HTMLDivElement>(null);
  const lastPath = useRef(pathname);
  const pending = useRef<Pending | null>(null);
  const busy = useRef(false);
  const watchdog = useRef<number | undefined>(undefined);
  const [lifted, setLifted] = useState(false);
  const [overlay, setOverlay] = useState<Snapshot | null>(null);

  useEffect(() => {
    // useReducedMotion() is null until it has checked: never let "unknown" switch animations back on
    if (reduced !== null) MotionGlobalConfig.skipAnimations = reduced;
  }, [reduced]);

  // Marks the page as hydrated (motion settings applied); visual tests wait for this.
  useEffect(() => {
    document.documentElement.dataset.hydrated = "";
  }, []);

  // Pre-load fonts and doodle tiles into the snapshot pipeline while the user reads.
  useEffect(() => {
    if (reduced || !content.current) return;
    const el = content.current;
    const t = window.setTimeout(() => {
      warmSnapshot(el);
      warmEngine(); // WebGL + shaders ready in a worker before any click
    }, 1200);
    return () => window.clearTimeout(t);
  }, [reduced]);

  const capture = useCallback((): Promise<ContentShot | null> => {
    const el = content.current;
    if (!el) return Promise.resolve(null);
    return withTimeout(
      captureContent(el).catch(() => null),
      CAPTURE_BUDGET_MS,
    );
  }, []);

  const reset = useCallback(() => {
    window.clearTimeout(watchdog.current);
    pending.current = null;
    busy.current = false;
    setLifted(false);
  }, []);

  const armWatchdog = useCallback(
    (from: string) => {
      window.clearTimeout(watchdog.current);
      watchdog.current = window.setTimeout(() => {
        if (location.pathname === from) reset(); // navigation never arrived: just drop the corner
      }, NAV_TIMEOUT_MS);
    },
    [reset],
  );

  // Link clicks: photograph first (page stays live), then navigate.
  useEffect(() => {
    if (reduced) return;
    const onClick = async (e: MouseEvent) => {
      if (e.defaultPrevented || e.button !== 0 || e.metaKey || e.ctrlKey || e.shiftKey || e.altKey) return;
      const a = (e.target as Element | null)?.closest?.("a[href]") as HTMLAnchorElement | null;
      if (!a || (a.target && a.target !== "_self") || a.hasAttribute("download")) return;
      const url = new URL(a.href, location.href);
      if (url.origin !== location.origin || url.pathname.startsWith("/api/")) return;
      if (url.pathname === location.pathname && url.search === location.search) return;
      if (busy.current) return; // a turn is in progress: let the link navigate normally
      e.preventDefault();
      e.stopPropagation();
      busy.current = true;
      performance.mark("turn:click");
      setLifted(true);
      const from = location.pathname;
      const href = url.pathname + url.search + url.hash;
      router.prefetch(href); // start fetching the next page while we photograph this one
      const shot = await capture();
      performance.mark("turn:captured");
      pending.current = { from, shot, ready: Promise.resolve(shot) };
      armWatchdog(from);
      router.push(href);
    };
    document.addEventListener("click", onClick, true);
    return () => document.removeEventListener("click", onClick, true);
  }, [reduced, router, capture, armWatchdog]);

  // Form submits (server actions that may redirect): photograph in the background.
  useEffect(() => {
    if (reduced) return;
    const onSubmit = () => {
      if (busy.current) return;
      const from = location.pathname;
      const entry: Pending = { from, shot: null, ready: capture() };
      pending.current = entry;
      void entry.ready.then((s) => {
        entry.shot = s;
      });
      // forget it if the action doesn't navigate
      setTimeout(() => {
        if (pending.current === entry && location.pathname === from) pending.current = null;
      }, 15_000);
    };
    document.addEventListener("submit", onSubmit, true);
    return () => document.removeEventListener("submit", onSubmit, true);
  }, [reduced, capture]);

  // The new page has committed: lay the old page over it before the first paint, then turn.
  useLayoutEffect(() => {
    if (pathname === lastPath.current) return;
    lastPath.current = pathname;
    const p = pending.current;
    pending.current = null;
    window.clearTimeout(watchdog.current);
    setLifted(false);
    if (!p || p.from === pathname || !p.shot) {
      busy.current = false;
      return;
    }
    performance.mark("turn:commit");
    try {
      const snap = composeScreen(p.shot);
      // off-thread turn if the worker is ready; otherwise the main-thread overlay
      if (!turn(snap, () => (busy.current = false))) setOverlay(snap);
    } catch {
      busy.current = false;
    }
  }, [pathname]);

  const done = useCallback(() => {
    setOverlay(null);
    busy.current = false;
  }, []);

  return (
    <MotionConfig reducedMotion="user">
      <div ref={content} className="relative z-10">
        {children}
      </div>
      {overlay && <CurlOverlay snap={overlay} onDone={done} />}
      <DogEar on={lifted} />
    </MotionConfig>
  );
}

/**
 * The page corner lifting under your finger while the next page loads.
 * Transform + opacity only, so it keeps moving even if the main thread is busy.
 */
function DogEar({ on }: { on: boolean }) {
  return (
    <div
      aria-hidden
      data-no-snapshot
      className="pointer-events-none fixed bottom-0 right-0 z-[38] size-[96px] origin-bottom-right transition-[transform,opacity] duration-300 ease-[var(--ease-out)]"
      style={{ transform: on ? "scale(1)" : "scale(0)", opacity: on ? 1 : 0 }}
    >
      <div
        className="size-full origin-bottom-right"
        style={{
          background: "linear-gradient(315deg, transparent 0 50%, #ebe5d9 50%, #fcfbf8 70%, #e2dacb 100%)",
          filter: "drop-shadow(-4px -4px 8px rgb(60 40 10 / .25))",
          animation: on ? "dogear-hold 1.6s ease-in-out infinite" : "none",
        }}
      />
    </div>
  );
}

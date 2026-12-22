"use client";
/**
 * Page loader between tabs: the bouncing terminal tile.
 *
 * Why client-side and not app/loading.tsx: loading.tsx comes from the server, so it
 * shows instantly only when Next prefetched it (production only), and a root one
 * doesn't fire for moves inside one section (/teacher/x -> /teacher/x/2025).
 * This listens for clicks on in-app links, shows the tile at once, and hides it
 * when the URL changes to the new page.
 */
import { usePathname } from "next/navigation";
import { useEffect, useState } from "react";
import { TerminalTile } from "./terminal-tile";

const GIVE_UP_MS = 15_000; // never leave the screen covered if a navigation fails silently

function isInAppNavigation(e: MouseEvent): boolean {
  if (e.defaultPrevented || e.button !== 0 || e.metaKey || e.ctrlKey || e.shiftKey || e.altKey) return false; // new tab/window
  const a = (e.target as Element | null)?.closest?.("a[href]");
  if (!(a instanceof HTMLAnchorElement)) return false;
  if (a.target && a.target !== "_self") return false;
  if (a.hasAttribute("download")) return false; // file downloads (e.g. Excel export) don't change the page
  const url = new URL(a.href, location.href);
  if (url.origin !== location.origin || url.pathname.startsWith("/api/")) return false;
  // same page (or only a #hash change): nothing to load
  return url.pathname !== location.pathname || url.search !== location.search;
}

export function NavLoader() {
  const pathname = usePathname();
  const [pending, setPending] = useState(false);

  useEffect(() => {
    // capture phase: runs before Next's <Link> handler, which is what starts the navigation
    const onClick = (e: MouseEvent) => {
      if (isInAppNavigation(e)) setPending(true);
    };
    document.addEventListener("click", onClick, true);
    return () => document.removeEventListener("click", onClick, true);
  }, []);

  // the new page has arrived (pathname is in the deps so this runs on every route change)
  // biome-ignore lint/correctness/useExhaustiveDependencies: pathname is the trigger, not a value we read
  useEffect(() => setPending(false), [pathname]);

  useEffect(() => {
    if (!pending) return;
    const id = setTimeout(() => setPending(false), GIVE_UP_MS);
    return () => clearTimeout(id);
  }, [pending]);

  if (!pending) return null;
  // A small card over the page, not a full-screen blur: the page stays visible, clicks pass through,
  // and there's no backdrop-filter repainting the animated backdrop every frame.
  return (
    <div role="status" className="page-loader pointer-events-none fixed inset-0 z-[90] flex items-center justify-center">
      <div className="flex flex-col items-center gap-4 rounded-xl border border-rule bg-paper-light px-8 pt-7 pb-5 shadow-[var(--shadow-sheet)]">
        <TerminalTile motion="bounce" tone="ink" size={52} />
        <p className="text-sm font-semibold text-ink-2">Loading…</p>
      </div>
    </div>
  );
}

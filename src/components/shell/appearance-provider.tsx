"use client";
/**
 * Holds the current appearance for the whole app and saves changes.
 *
 * Changes apply instantly (optimistic update) and are saved in the background;
 * if the server refuses, just the keys that failed roll back and a toast says why.
 * Themes (scene, colours, pulses) are for students; staff can only switch light/dark
 * (the server enforces that too, in saveAppearance).
 * "Pause motion" is per device (localStorage), not per account: it's about the
 * screen in front of you, like a lab projector.
 */
import { createContext, type ReactNode, useCallback, useContext, useEffect, useLayoutEffect, useMemo, useState } from "react";
import { toast } from "sonner";
import { saveAppearance } from "@/app/actions/appearance";
import type { Appearance, AppearanceInput } from "@/lib/appearance";
import type { AppearanceState } from "@/lib/appearance-server";
import { applyTheme, onSystemThemeChange, type ResolvedTheme } from "@/lib/theme";

const PAUSE_KEY = "ll-backdrop-paused";

type Ctx = {
  appearance: AppearanceState;
  resolved: ResolvedTheme;
  reducedMotion: boolean;
  paused: boolean;
  setPaused: (p: boolean) => void;
  update: (patch: AppearanceInput) => void;
};

const AppearanceContext = createContext<Ctx | null>(null);

export function useAppearance() {
  const c = useContext(AppearanceContext);
  if (!c) throw new Error("useAppearance outside AppearanceProvider");
  return c;
}

export function AppearanceProvider({ initial, children }: { initial: AppearanceState; children: ReactNode }) {
  const [appearance, setAppearance] = useState(initial);
  const [resolved, setResolved] = useState<ResolvedTheme>("light");
  const [reducedMotion, setReduced] = useState(false);
  const [paused, setPausedState] = useState(false);

  // A new person signed in or out: the server sent a different starting point.
  useEffect(() => setAppearance(initial), [initial]);

  // Students' colours tint the whole page (tokens.css keys off these). A layout effect, so it lands
  // before the backdrop's own (passive) effect reads the colours back: children's effects run first.
  useLayoutEffect(() => {
    const html = document.documentElement;
    html.dataset.audience = appearance.audience;
    if (appearance.audience === "student") html.dataset.palette = appearance.palette;
    else delete html.dataset.palette;
  }, [appearance.audience, appearance.palette]);

  // Show the chosen theme, and follow the OS while the choice is "System".
  useEffect(() => {
    setResolved(applyTheme(appearance.theme));
    if (appearance.theme !== "SYSTEM") return;
    return onSystemThemeChange(() => setResolved(applyTheme("SYSTEM")));
  }, [appearance.theme]);

  useEffect(() => {
    const mq = window.matchMedia("(prefers-reduced-motion: reduce)");
    const sync = () => setReduced(mq.matches);
    sync();
    mq.addEventListener("change", sync);
    try {
      setPausedState(localStorage.getItem(PAUSE_KEY) === "1");
    } catch {
      /* storage blocked: default to playing */
    }
    return () => mq.removeEventListener("change", sync);
  }, []);

  const setPaused = useCallback((p: boolean) => {
    setPausedState(p);
    try {
      localStorage.setItem(PAUSE_KEY, p ? "1" : "0");
    } catch {
      /* fine: just not remembered */
    }
  }, []);

  const update = useCallback((patch: AppearanceInput) => {
    let before: Partial<Appearance> = {};
    setAppearance((cur) => {
      before = Object.fromEntries(Object.keys(patch).map((k) => [k, cur[k as keyof Appearance]]));
      return { ...cur, ...patch };
    });
    void saveAppearance(patch)
      .then((r) => {
        if (r.ok) return;
        setAppearance((cur) => ({ ...cur, ...before }));
        toast.error(r.error);
      })
      .catch(() => {
        setAppearance((cur) => ({ ...cur, ...before }));
        toast.error("Couldn't save that. Check your connection and try again.");
      });
  }, []);

  const value = useMemo(
    () => ({ appearance, resolved, reducedMotion, paused, setPaused, update }),
    [appearance, resolved, reducedMotion, paused, setPaused, update],
  );
  return <AppearanceContext.Provider value={value}>{children}</AppearanceContext.Provider>;
}

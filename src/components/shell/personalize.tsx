"use client";
/**
 * Appearance controls:
 *   ThemeSwitch          System / Light / Dark (everyone)
 *   SettingsPanel        theme and motion for everyone; background, colours and
 *                        pulses for students only (audience comes from the server,
 *                        and saveAppearance refuses them for anyone else)
 *   BackdropPauseButton  always-visible pause for the moving background (WCAG 2.2.2)
 *
 * The choices are real radio inputs styled as cards: arrow keys, screen-reader
 * "2 of 4, selected" and form semantics come for free.
 * The panel doesn't dim the page, so the backdrop previews live behind it.
 */
import { Dialog as DialogPrimitive } from "@base-ui/react/dialog";
import { Desktop, Moon, Pause, Play, Sun, X } from "@phosphor-icons/react";
import { type ReactNode, useId } from "react";
import { Button } from "@/components/ui/button";
import {
  BACKDROP_INFO,
  BACKDROPS,
  type Backdrop,
  PALETTE_COLORS,
  PALETTES,
  type PaletteName,
  THEMES,
  type ThemePref,
} from "@/lib/appearance";
import { cn } from "@/lib/utils";
import { useAppearance } from "./appearance-provider";

/* ───────────── theme ───────────── */

const THEME_INFO: Record<ThemePref, { label: string; Icon: typeof Sun }> = {
  SYSTEM: { label: "System", Icon: Desktop },
  LIGHT: { label: "Light", Icon: Sun },
  DARK: { label: "Dark", Icon: Moon },
};

export function ThemeSwitch({ className }: { className?: string }) {
  const { appearance, update } = useAppearance();
  const name = useId();
  return (
    <div role="radiogroup" aria-label="Theme" className={cn("grid grid-cols-3 gap-1 rounded-lg bg-paper-deep p-1", className)}>
      {THEMES.map((t) => {
        const { label, Icon } = THEME_INFO[t];
        return (
          <label
            key={t}
            className="flex cursor-pointer items-center justify-center gap-1.5 rounded-md px-2 py-1.5 text-xs font-medium text-ink-2 transition-colors has-checked:bg-paper-light has-checked:text-ink has-checked:shadow-card has-focus-visible:outline-2 has-focus-visible:outline-pen"
          >
            <input
              type="radio"
              name={name}
              value={t}
              checked={appearance.theme === t}
              onChange={() => update({ theme: t })}
              className="sr-only"
            />
            <Icon size={15} weight="bold" aria-hidden />
            {label}
          </label>
        );
      })}
    </div>
  );
}

/* ───────────── mini previews (5x7 squares) ───────────── */

// cells: [x, y, colour index 0-2, opacity]
const PREVIEW: Record<Backdrop, [number, number, number, number][]> = {
  NIGHT_SKY: [
    [1, 0, 0, 0.5],
    [5, 1, 0, 0.8],
    [0, 3, 0, 0.35],
    [3, 3, 1, 0.5],
    [6, 4, 0, 0.6],
    [2, 1, 2, 0.4],
    [3, 2, 2, 0.7],
    [4, 2, 2, 1],
  ],
  MAZE: [
    ...[0, 1, 2, 3, 4, 5, 6].map((x) => [x, 0, 0, 0.3] as [number, number, number, number]),
    [0, 1, 0, 0.3],
    [4, 1, 0, 0.3],
    [6, 1, 0, 0.3],
    ...[0, 1, 2, 4, 5, 6].map((x) => [x, 2, 0, 0.3] as [number, number, number, number]),
    [2, 3, 0, 0.3],
    [6, 3, 0, 0.3],
    ...[0, 1, 2, 3, 4, 5, 6].map((x) => [x, 4, 0, 0.3] as [number, number, number, number]),
    [0, 0, 2, 1],
    [0, 1, 2, 1],
    [0, 2, 2, 1],
    [1, 2, 2, 1],
    [2, 2, 2, 1],
    [2, 3, 2, 1],
    [2, 4, 2, 1],
    [3, 4, 2, 1],
    [4, 4, 2, 1],
    [5, 4, 2, 1],
    [6, 4, 2, 1],
  ],
  SAND: [
    [3, 0, 0, 0.8],
    [3, 1, 0, 0.6],
    ...[1, 2, 3, 4, 5].map((x) => [x, 3, x % 2, 0.75] as [number, number, number, number]),
    ...[2, 3, 4].map((x) => [x, 2, 1, 0.75] as [number, number, number, number]),
    ...[0, 1, 2, 3, 4, 5, 6].map((x) => [x, 4, 2, 0.75] as [number, number, number, number]),
  ],
  STILL: [],
};

function Preview({ kind, colors }: { kind: Backdrop; colors: readonly string[] }) {
  // useId has characters like ":" or "«" that break url(#...); keep it plain
  const grid = `pv${useId().replace(/[^a-zA-Z0-9_-]/g, "")}`;
  return (
    <svg aria-hidden viewBox="0 0 70 50" className="h-auto w-full rounded-md bg-paper">
      <defs>
        <pattern id={grid} width="10" height="10" patternUnits="userSpaceOnUse">
          <path d="M10 0H0V10" fill="none" stroke="currentColor" strokeOpacity="0.12" strokeWidth="0.6" />
        </pattern>
      </defs>
      <rect width="70" height="50" fill={`url(#${grid})`} className="text-ink" />
      {PREVIEW[kind].map(([x, y, c, o]) => (
        <rect key={`${x}-${y}-${c}`} x={x * 10 + 1} y={y * 10 + 1} width="8" height="8" rx="1" fill={colors[c]} opacity={o} />
      ))}
    </svg>
  );
}

/* ───────────── personalize panel ───────────── */

function Section({ title, hint, children }: { title: string; hint?: string; children: ReactNode }) {
  return (
    <fieldset className="mt-7 first-of-type:mt-0">
      <legend className="text-sm font-semibold text-ink">{title}</legend>
      {hint && <p className="mt-1 text-sm text-ink-2">{hint}</p>}
      <div className="mt-3">{children}</div>
    </fieldset>
  );
}

function Switch({ checked, onChange, label, hint }: { checked: boolean; onChange: (v: boolean) => void; label: string; hint: string }) {
  return (
    <button
      type="button"
      role="switch"
      aria-checked={checked}
      onClick={() => onChange(!checked)}
      className="flex w-full cursor-pointer items-start justify-between gap-4 rounded-xl border border-ink/12 bg-paper-light p-3.5 text-left"
    >
      <span>
        <span className="block text-sm font-medium text-ink">{label}</span>
        <span className="mt-0.5 block text-xs text-ink-2">{hint}</span>
      </span>
      <span
        aria-hidden
        className={cn(
          "relative mt-0.5 h-6 w-10 shrink-0 rounded-full transition-colors duration-200",
          checked ? "bg-pen" : "bg-rule-strong",
        )}
      >
        <span
          className={cn(
            "absolute top-0.5 left-0.5 size-5 rounded-full bg-paper-light shadow-card transition-transform duration-200 ease-[var(--ease-out)]",
            checked && "translate-x-4",
          )}
        />
      </span>
    </button>
  );
}

export function SettingsPanel({ open, onOpenChange }: { open: boolean; onOpenChange: (o: boolean) => void }) {
  const { appearance, resolved, reducedMotion, paused, setPaused, update } = useAppearance();
  const student = appearance.audience === "student";
  const colors = PALETTE_COLORS[appearance.palette][resolved];

  return (
    <DialogPrimitive.Root open={open} onOpenChange={onOpenChange}>
      <DialogPrimitive.Portal>
        <DialogPrimitive.Backdrop className="fixed inset-0 z-50" />
        <DialogPrimitive.Popup
          data-personalize
          className="fixed inset-y-2 right-2 z-50 flex w-[min(26rem,calc(100vw-1rem))] flex-col overflow-hidden rounded-2xl border border-ink/15 bg-paper-light text-ink shadow-card-hover outline-none duration-300 ease-[var(--ease-out)] data-open:animate-in data-open:slide-in-from-right-8 data-open:fade-in-0 data-closed:animate-out data-closed:slide-out-to-right-8 data-closed:fade-out-0"
        >
          <header className="flex items-start justify-between gap-4 border-b border-ink/10 px-6 pt-6 pb-4">
            <div>
              <DialogPrimitive.Title className="font-display text-2xl font-semibold">Settings</DialogPrimitive.Title>
              <DialogPrimitive.Description className="mt-1 text-sm text-ink-2">
                {student ? "Saved to your account, so your theme follows you to any phone or laptop." : "Remembered on this device."}
              </DialogPrimitive.Description>
            </div>
            <DialogPrimitive.Close render={<Button variant="ghost" size="icon-sm" aria-label="Close" />}>
              <X weight="bold" />
            </DialogPrimitive.Close>
          </header>

          <div className="flex-1 overflow-y-auto px-6 py-5" data-lenis-prevent>
            <Section title="Theme">
              <ThemeSwitch />
            </Section>

            {student && (
              <>
                <Section title="Background" hint="Your theme. Only you see it.">
                  {reducedMotion && (
                    <p className="mb-3 rounded-lg bg-paper-deep p-3 text-sm text-ink-2">
                      Your device asks for reduced motion, so the background stays still whatever you pick.
                    </p>
                  )}
                  <div className="grid grid-cols-2 gap-3">
                    {BACKDROPS.map((b) => (
                      <label
                        key={b}
                        className="group cursor-pointer rounded-xl border border-ink/12 bg-paper-light p-2.5 transition-[border-color,box-shadow] has-checked:border-pen has-checked:shadow-[0_0_0_1px_var(--pen-blue)] has-focus-visible:outline-2 has-focus-visible:outline-offset-2 has-focus-visible:outline-pen"
                      >
                        <input
                          type="radio"
                          name="ll-backdrop"
                          value={b}
                          checked={appearance.backdrop === b}
                          onChange={() => update({ backdrop: b })}
                          className="sr-only"
                        />
                        <Preview kind={b} colors={colors} />
                        <span className="mt-2 block text-sm font-medium">{BACKDROP_INFO[b].label}</span>
                        <span className="mt-0.5 block text-xs leading-snug text-ink-2">{BACKDROP_INFO[b].blurb}</span>
                      </label>
                    ))}
                  </div>
                </Section>

                <Section title="Colours" hint="Tints the page and the squares. Each set has its own light and dark version.">
                  <div className="grid grid-cols-3 gap-2">
                    {PALETTES.map((p: PaletteName) => (
                      <label
                        key={p}
                        className="flex cursor-pointer flex-col items-center gap-1.5 rounded-xl border border-ink/12 bg-paper-light px-2 py-2.5 transition-[border-color,box-shadow] has-checked:border-pen has-checked:shadow-[0_0_0_1px_var(--pen-blue)] has-focus-visible:outline-2 has-focus-visible:outline-offset-2 has-focus-visible:outline-pen"
                      >
                        <input
                          type="radio"
                          name="ll-palette"
                          value={p}
                          checked={appearance.palette === p}
                          onChange={() => update({ palette: p })}
                          className="sr-only"
                        />
                        <span aria-hidden className="flex gap-1">
                          {PALETTE_COLORS[p][resolved].map((c) => (
                            <span key={c} className="size-3.5 rounded-[3px]" style={{ background: c }} />
                          ))}
                        </span>
                        <span className="text-xs font-medium">{PALETTE_COLORS[p].label}</span>
                      </label>
                    ))}
                  </div>
                </Section>
              </>
            )}

            <Section title="Motion">
              <div className="grid gap-2">
                {student && (
                  <Switch
                    checked={appearance.pulses}
                    onChange={(v) => update({ pulses: v })}
                    label="Event pulses"
                    hint="A green glow when you check in to a lab."
                  />
                )}
                <Switch checked={paused} onChange={setPaused} label="Pause the background" hint="Freezes it on this device only." />
              </div>
            </Section>
          </div>
        </DialogPrimitive.Popup>
      </DialogPrimitive.Portal>
    </DialogPrimitive.Root>
  );
}

/* ───────────── pause button ───────────── */

export function BackdropPauseButton() {
  const { appearance, reducedMotion, paused, setPaused } = useAppearance();
  if (reducedMotion || (appearance.audience === "student" && appearance.backdrop === "STILL")) return null;
  const label = paused ? "Play background animation" : "Pause background animation";
  return (
    <button
      type="button"
      onClick={() => setPaused(!paused)}
      aria-pressed={paused}
      aria-label={label}
      title={label}
      className="fixed bottom-4 left-4 z-40 flex size-9 cursor-pointer items-center justify-center rounded-full border border-ink/12 bg-paper-light/90 text-ink-2 shadow-card backdrop-blur-sm transition-colors hover:text-ink sm:bottom-6 sm:left-6"
    >
      {paused ? <Play size={14} weight="fill" /> : <Pause size={14} weight="fill" />}
    </button>
  );
}

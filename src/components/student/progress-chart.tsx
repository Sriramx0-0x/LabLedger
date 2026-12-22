"use client";
/**
 * The student's centrepiece: their score per lab against the CLASS AVERAGE only.
 * Privacy: this component only ever receives the student's own scores and one
 * averaged number per lab (computed server-side). No classmate's mark, name or
 * rank reaches the student's browser.
 */
import { ArrowCounterClockwise, ArrowDown, ArrowUp, Minus } from "@phosphor-icons/react";
import { motion, useReducedMotion } from "framer-motion";
import { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState } from "react";
import { Area, CartesianGrid, ComposedChart, Line, ReferenceArea, ResponsiveContainer, Tooltip, XAxis, YAxis } from "recharts";
import { fmt, TIER_COLOR, tierFor } from "@/lib/marks";
import { cn } from "@/lib/utils";
import { ChartIntro } from "./chart-intro";

/**
 * Played every time someone enters the site (a new tab, a reload, signing in), but
 * not again when they move around inside the app and come back to their page.
 * A module variable does exactly that: it lives as long as the loaded page, and a
 * fresh page load starts it again at false. (sessionStorage would survive reloads.)
 * The Replay button plays it on demand.
 */
let introPlayed = false;

type Point = { lab: string; labNumber: number; you: number | null; cls: number | null; present: boolean; live: boolean };

const AXIS = { fill: "var(--ink-2)", fontSize: 12, fontFamily: "var(--font-mono)" };

export function ProgressChart({
  mine,
  classAvg,
  maxMark,
  yourAverage,
  subject,
  who,
  embedded = false,
  intro = false,
  figures = true,
}: {
  mine: { labNumber: number; score: number | null; present: boolean }[];
  classAvg: { labNumber: number; avg: number | null; live: boolean }[];
  maxMark: number;
  yourAverage: number | null;
  subject: string;
  /** Teacher view: the student's name instead of "you" (the default is the student's own page). */
  who?: string;
  /** Inside another panel: no card frame of its own. */
  embedded?: boolean;
  /** Student home only: open with the 3D ribbons that fold flat into this chart. */
  intro?: boolean;
  /** The average / class / difference chips. Off where the page already shows those numbers. */
  figures?: boolean;
}) {
  const first = who?.split(/\s+/)[0];
  const [compact, setCompact] = useState(false);
  useEffect(() => {
    const mq = window.matchMedia("(max-width: 640px)");
    const sync = () => setCompact(mq.matches);
    sync();
    mq.addEventListener("change", sync);
    return () => mq.removeEventListener("change", sync);
  }, []);
  const data: Point[] = useMemo(
    () =>
      classAvg.map((c) => {
        const m = mine.find((x) => x.labNumber === c.labNumber);
        return {
          lab: `Lab ${c.labNumber}`,
          labNumber: c.labNumber,
          you: m?.score ?? null,
          cls: c.avg,
          present: m?.present ?? false,
          live: c.live,
        };
      }),
    [classAvg, mine],
  );
  const clsVals = data.map((d) => d.cls).filter((v): v is number => v != null);
  const classAverage = clsVals.length ? clsVals.reduce((a, b) => a + b, 0) / clsVals.length : null;
  const diff = yourAverage != null && classAverage != null ? yourAverage - classAverage : null;
  /* ---- the 3D → 2D opening (student home only) ----
   * "off": just the chart. "run": the chart is drawn but hidden while the intro
   * canvas plays on top of it (the intro measures the chart to land on it).
   * "done": the canvas hands over and the chart fades in, without its own draw-on
   * animation (the intro already did that job). */
  const reduced = useReducedMotion();
  const [phase, setPhase] = useState<"off" | "run" | "done">("off");
  const box = useRef<HTMLDivElement>(null);
  const bar = useRef<HTMLDivElement>(null);
  const play = useCallback(() => {
    if (bar.current) bar.current.style.transform = "scaleX(0)";
    setPhase("run");
  }, []);
  // decided before the first paint, so the chart never flashes up and then vanishes
  // biome-ignore lint/correctness/useExhaustiveDependencies: decided once, on mount (a later change of props mustn't replay it)
  useLayoutEffect(() => {
    if (!intro || reduced || data.length === 0) return;
    // marked as played only once it has really finished or been skipped (onIntroDone): right
    // after signing in the page mounts this chart twice, and the first mount must not use it up
    if (!introPlayed) setPhase("run");
  }, []);
  const introYou = useMemo(() => data.map((d) => (d.present ? d.you : null)), [data]);
  const introCls = useMemo(() => data.map((d) => d.cls), [data]);
  const dotColors = useMemo(() => introYou.flatMap((v) => (v == null ? [] : [TIER_COLOR[tierFor(v, maxMark)]])), [introYou, maxMark]);
  const onIntroDone = useCallback(() => {
    introPlayed = true;
    setPhase("done");
  }, []);
  const animateLines = phase === "off";

  const bands: [number, number, string][] = [
    [0, 0.4, "poor"],
    [0.4, 0.55, "low"],
    [0.55, 0.72, "avg"],
    [0.72, 0.9, "good"],
    [0.9, 1, "great"],
  ];

  return (
    <div className={cn("relative", !embedded && "overflow-hidden rounded-lg border border-rule bg-paper-light p-5 sm:p-8")}>
      {intro && (
        // how far the opening has played; fades once the chart has taken over
        <div
          aria-hidden
          className={cn(
            "absolute inset-x-0 top-0 h-[3px] bg-paper-deep transition-opacity duration-700",
            phase === "run" ? "opacity-100" : "opacity-0 delay-500",
          )}
        >
          <div ref={bar} className="h-full origin-left bg-pen" style={{ transform: "scaleX(0)" }} />
        </div>
      )}
      <div className="flex flex-col gap-5 sm:flex-row sm:items-end sm:justify-between">
        <div>
          <h2 className="text-2xl leading-tight font-bold">Marks by lab</h2>
          <p className="mt-1 text-[0.9375rem] text-ink-2">
            {subject}. {first ? `${first}'s` : "Your"} mark in each lab against the class average.
          </p>
        </div>
        <dl className="flex flex-wrap items-center gap-3">
          {figures && (
            <>
              <Chip
                label={who ? "Their average" : "Your average"}
                value={fmt(yourAverage)}
                color={TIER_COLOR[tierFor(yourAverage, maxMark)]}
              />
              <Chip label="Class average" value={fmt(classAverage)} color="var(--ink-3)" dashed />
              {diff != null && (
                <div
                  className={cn(
                    "flex items-center gap-2 rounded-lg border border-rule px-3.5 py-2",
                    diff > 0.15
                      ? "bg-[color-mix(in_oklab,var(--moss)_18%,var(--paper-light))]"
                      : diff < -0.15
                        ? "bg-[color-mix(in_oklab,var(--pen-red)_14%,var(--paper-light))]"
                        : "bg-paper",
                  )}
                >
                  {diff > 0.15 ? (
                    <ArrowUp weight="bold" className="text-moss" />
                  ) : diff < -0.15 ? (
                    <ArrowDown weight="bold" className="text-redpen" />
                  ) : (
                    <Minus weight="bold" />
                  )}
                  <span className="text-sm font-semibold">
                    {Math.abs(diff) <= 0.15
                      ? "Level with the class"
                      : `${Math.abs(diff).toFixed(1)} ${diff > 0 ? "above" : "below"} the class`}
                  </span>
                </div>
              )}
            </>
          )}
          {/* hidden by CSS, not left out: the server can't know who prefers less motion, and its page must match the browser's */}
          {intro && data.length > 0 && (
            <button
              type="button"
              onClick={phase === "run" ? onIntroDone : play}
              className="flex min-h-11 cursor-pointer items-center gap-1.5 rounded-lg px-3 text-sm font-semibold text-ink-2 transition-colors hover:bg-paper-deep hover:text-ink motion-reduce:hidden"
            >
              {phase === "run" ? (
                "Skip"
              ) : (
                <>
                  <ArrowCounterClockwise weight="bold" className="size-4" /> Replay
                </>
              )}
            </button>
          )}
        </dl>
      </div>

      {data.length === 0 ? (
        <p className="py-20 text-center text-ink-2">
          {who ? "The graph starts after their first lab." : "Your graph starts after your first lab."}
        </p>
      ) : (
        <motion.div
          ref={box}
          className="relative mt-6 h-[clamp(300px,46vh,460px)] w-full"
          initial={{ opacity: 0, y: 16 }}
          animate={{ opacity: 1, y: 0 }}
          transition={{ duration: phase === "off" ? 0.6 : 0, delay: phase === "off" ? 0.2 : 0 }}
          role="img"
          aria-label={`Line chart of ${who ? `${who}'s` : "your"} score in each lab compared with the class average. ${data
            .map((d) => `${d.lab}: ${first ?? "you"} ${d.present ? fmt(d.you) : "absent"}, class ${fmt(d.cls)}`)
            .join("; ")}.`}
        >
          {phase === "run" && (
            <ChartIntro host={box} you={introYou} cls={introCls} dotColors={dotColors} maxMark={maxMark} bar={bar} onDone={onIntroDone} />
          )}
          <div className={cn("size-full transition-opacity duration-500", phase === "run" ? "opacity-0" : "opacity-100")}>
            <ResponsiveContainer>
              <ComposedChart data={data} margin={{ top: 12, right: 18, bottom: 4, left: -12 }} accessibilityLayer>
                <defs>
                  <linearGradient id="youFill" x1="0" y1="0" x2="0" y2="1">
                    <stop offset="0%" stopColor="var(--pen-blue)" stopOpacity={0.12} />
                    <stop offset="100%" stopColor="var(--pen-blue)" stopOpacity={0} />
                  </linearGradient>
                </defs>
                {bands.map(([a, b, t]) => (
                  <ReferenceArea
                    key={t}
                    y1={a * maxMark}
                    y2={b * maxMark}
                    fill={TIER_COLOR[t as keyof typeof TIER_COLOR]}
                    fillOpacity={0.07}
                    stroke="none"
                    ifOverflow="hidden"
                  />
                ))}
                <CartesianGrid stroke="var(--rule)" strokeDasharray="2 6" vertical={false} />
                <XAxis
                  dataKey="lab"
                  tick={AXIS}
                  interval={0}
                  tickFormatter={(v: string) => (compact ? v.replace("Lab ", "L") : v)}
                  axisLine={{ stroke: "var(--rule-strong)", strokeWidth: 1 }}
                  tickLine={false}
                  dy={6}
                />
                <YAxis
                  domain={[0, maxMark]}
                  ticks={Array.from({ length: maxMark + 1 }, (_, i) => i)}
                  tick={AXIS}
                  axisLine={false}
                  tickLine={false}
                />
                <Tooltip
                  content={<Tip maxMark={maxMark} who={first} />}
                  cursor={{ stroke: "var(--ink-3)", strokeWidth: 1, strokeDasharray: "3 4" }}
                  wrapperStyle={{ outline: "none" }}
                />
                <Line
                  type="monotone"
                  dataKey="cls"
                  name="Class average"
                  stroke="var(--ink-3)"
                  strokeWidth={1.75}
                  strokeDasharray="5 5"
                  dot={false}
                  activeDot={{ r: 4, fill: "var(--paper-light)", stroke: "var(--ink-3)", strokeWidth: 2 }}
                  connectNulls
                  isAnimationActive={animateLines}
                  animationDuration={1200}
                />
                <Area
                  type="monotone"
                  dataKey="you"
                  name={first ?? "You"}
                  stroke="var(--pen-blue)"
                  strokeWidth={2.5}
                  fill="url(#youFill)"
                  connectNulls
                  isAnimationActive={animateLines}
                  animationDuration={1500}
                  dot={(p: { cx?: number; cy?: number; payload?: Point; index?: number }) => (
                    <ScoreDot key={p.index} cx={p.cx} cy={p.cy} value={p.payload?.you ?? null} maxMark={maxMark} />
                  )}
                  activeDot={{ r: 7, stroke: "var(--paper-light)", strokeWidth: 2.5, fill: "var(--pen-blue)" }}
                />
              </ComposedChart>
            </ResponsiveContainer>
          </div>
        </motion.div>
      )}

      <div className="mt-4 flex flex-wrap items-center justify-center gap-x-6 gap-y-2 text-xs text-ink-2">
        <span className="flex items-center gap-2">
          <span className="h-[3px] w-6 rounded bg-pen" /> {first ?? "you"}
        </span>
        <span className="flex items-center gap-2">
          <span className="w-6 border-t-[2.5px] border-dashed border-ink-3" /> class average (everyone in {who ? "the" : "your"} batch,
          averaged)
        </span>
      </div>
    </div>
  );
}

function Chip({ label, value, color, dashed }: { label: string; value: string; color: string; dashed?: boolean }) {
  return (
    <div className="rounded-lg border border-rule bg-paper px-3.5 py-1.5">
      <dt className="flex items-center gap-1.5 text-sm text-ink-2">
        <span
          className={cn("w-3", dashed ? "border-t border-dashed" : "h-[3px] rounded")}
          style={dashed ? { borderColor: color } : { background: color }}
        />
        {label}
      </dt>
      <dd className="text-2xl leading-tight font-bold tabular-nums">{value}</dd>
    </div>
  );
}

function ScoreDot({ cx, cy, value, maxMark }: { cx?: number; cy?: number; value: number | null; maxMark: number }) {
  if (cx == null || cy == null || value == null) return <g />;
  return <circle cx={cx} cy={cy} r={5} fill={TIER_COLOR[tierFor(value, maxMark)]} stroke="var(--paper-light)" strokeWidth={2} />;
}

function Tip({ active, payload, maxMark, who }: { active?: boolean; payload?: { payload: Point }[]; maxMark: number; who?: string }) {
  const d = payload?.[0]?.payload;
  if (!active || !d) return null;
  const diff = d.you != null && d.cls != null ? d.you - d.cls : null;
  return (
    <div className="min-w-44 rounded-2xl border border-ink/15 bg-paper-light px-4 py-3 shadow-card">
      <p className="font-display text-lg font-semibold">{d.lab}</p>
      {d.live && !d.present ? (
        <p className="text-sm text-pen">Happening now</p>
      ) : !d.present ? (
        <p className="text-sm font-medium text-redpen">{who ? `${who} was absent` : "You were absent"}</p>
      ) : (
        <p className="flex items-baseline justify-between gap-4 text-sm">
          <span className="text-ink-2">{who ?? "You"}</span>
          <span className="font-display text-xl font-semibold" style={{ color: TIER_COLOR[tierFor(d.you, maxMark)] }}>
            {d.you == null ? "pending" : `${fmt(d.you)} / ${maxMark}`}
          </span>
        </p>
      )}
      <p className="flex items-baseline justify-between gap-4 text-sm">
        <span className="text-ink-2">Class average</span>
        <span className="font-semibold tabular-nums">{fmt(d.cls)}</span>
      </p>
      {diff != null && (
        <p className={cn("mt-1 text-sm leading-none", diff >= 0 ? "text-moss" : "text-redpen")}>
          {Math.abs(diff) < 0.05
            ? "level with the class"
            : `${diff > 0 ? "+" : "−"}${Math.abs(diff).toFixed(1)} ${diff > 0 ? "above" : "below"} class`}
        </p>
      )}
    </div>
  );
}

"use client";
/**
 * The student's centrepiece: their score per lab against the CLASS AVERAGE only.
 * Privacy: this component only ever receives the student's own scores and one
 * averaged number per lab (computed server-side). No classmate's mark, name or
 * rank reaches the student's browser.
 */
import { ArrowDown, ArrowUp, Minus } from "@phosphor-icons/react";
import { motion } from "framer-motion";
import { useEffect, useState } from "react";
import { Area, CartesianGrid, ComposedChart, Line, ReferenceArea, ResponsiveContainer, Tooltip, XAxis, YAxis } from "recharts";
import { fmt, TIER_COLOR, tierFor } from "@/lib/marks";
import { cn } from "@/lib/utils";

type Point = { lab: string; labNumber: number; you: number | null; cls: number | null; present: boolean; live: boolean };

const AXIS = { fill: "var(--ink-2)", fontSize: 12, fontFamily: "var(--font-jetbrains)" };

export function ProgressChart({
  mine,
  classAvg,
  maxMark,
  yourAverage,
  subject,
  who,
  embedded = false,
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
  const data: Point[] = classAvg.map((c) => {
    const m = mine.find((x) => x.labNumber === c.labNumber);
    return {
      lab: `Lab ${c.labNumber}`,
      labNumber: c.labNumber,
      you: m?.score ?? null,
      cls: c.avg,
      present: m?.present ?? false,
      live: c.live,
    };
  });
  const clsVals = data.map((d) => d.cls).filter((v): v is number => v != null);
  const classAverage = clsVals.length ? clsVals.reduce((a, b) => a + b, 0) / clsVals.length : null;
  const diff = yourAverage != null && classAverage != null ? yourAverage - classAverage : null;
  const bands: [number, number, string][] = [
    [0, 0.4, "poor"],
    [0.4, 0.55, "low"],
    [0.55, 0.72, "avg"],
    [0.72, 0.9, "good"],
    [0.9, 1, "great"],
  ];

  return (
    <div className={cn(!embedded && "rounded-lg border border-rule bg-paper-light p-5 sm:p-8")}>
      <div className="flex flex-col gap-5 sm:flex-row sm:items-end sm:justify-between">
        <div>
          <h2 className="text-[clamp(1.5rem,1.2rem+1.2vw,2rem)] leading-tight font-bold">{subject}, lab by lab</h2>
          <p className="mt-1 text-[0.9375rem] text-ink-2">
            {first ? `${first}'s` : "Your"} mark in each lab, with the class average as a dashed line.
          </p>
        </div>
        <dl className="flex flex-wrap gap-3">
          <Chip label={who ? "Their average" : "Your average"} value={fmt(yourAverage)} color={TIER_COLOR[tierFor(yourAverage, maxMark)]} />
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
                {Math.abs(diff) <= 0.15 ? "Level with the class" : `${Math.abs(diff).toFixed(1)} ${diff > 0 ? "above" : "below"} the class`}
              </span>
            </div>
          )}
        </dl>
      </div>

      {data.length === 0 ? (
        <p className="py-20 text-center text-ink-2">
          {who ? "The graph starts after their first lab." : "Your graph starts after your first lab."}
        </p>
      ) : (
        <motion.div
          className="mt-6 h-[clamp(300px,46vh,460px)] w-full"
          initial={{ opacity: 0, y: 16 }}
          animate={{ opacity: 1, y: 0 }}
          transition={{ duration: 0.6, delay: 0.2 }}
          role="img"
          aria-label={`Line chart of ${who ? `${who}'s` : "your"} score in each lab compared with the class average. ${data
            .map((d) => `${d.lab}: ${first ?? "you"} ${d.present ? fmt(d.you) : "absent"}, class ${fmt(d.cls)}`)
            .join("; ")}.`}
        >
          <ResponsiveContainer>
            <ComposedChart data={data} margin={{ top: 12, right: 18, bottom: 4, left: -12 }} accessibilityLayer>
              <defs>
                <linearGradient id="youFill" x1="0" y1="0" x2="0" y2="1">
                  <stop offset="0%" stopColor="var(--pen-blue)" stopOpacity={0.22} />
                  <stop offset="100%" stopColor="var(--pen-blue)" stopOpacity={0.02} />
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
                animationDuration={1500}
                dot={(p: { cx?: number; cy?: number; payload?: Point; index?: number }) => (
                  <ScoreDot key={p.index} cx={p.cx} cy={p.cy} value={p.payload?.you ?? null} maxMark={maxMark} />
                )}
                activeDot={{ r: 7, stroke: "var(--paper-light)", strokeWidth: 2.5, fill: "var(--pen-blue)" }}
              />
            </ComposedChart>
          </ResponsiveContainer>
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
        <span className="flex items-center gap-2">
          <span className="h-2.5 w-16 rounded-full opacity-60" style={{ background: "var(--grad-performance)" }} /> score bands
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

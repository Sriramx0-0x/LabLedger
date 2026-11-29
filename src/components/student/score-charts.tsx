"use client";
import { Bar, BarChart, Cell, ResponsiveContainer, Tooltip, XAxis, YAxis } from "recharts";
import { fmt, MARK_LABELS, type MarkField, TIER_COLOR, tierFor } from "@/lib/marks";

const AXIS = { fill: "var(--ink-2)", fontSize: 12, fontFamily: "var(--font-jetbrains)" };

/** Where the student's marks come from: average of each of the 4 components (own data only). */
export function ComponentBars({ components, maxMark }: { components: { field: MarkField; avg: number | null }[]; maxMark: number }) {
  const comp = components.map((c) => ({ name: MARK_LABELS[c.field].long.replace(" (portal)", ""), avg: c.avg ?? 0, raw: c.avg }));
  return (
    <section className="rounded-2xl border-2 border-ink bg-paper-light p-5 shadow-[4px_4px_0_var(--ink)]">
      <div className="mb-3 flex items-baseline justify-between gap-3">
        <h2 className="font-display text-xl font-semibold">Where your marks come from</h2>
        <p className="font-hand text-lg text-ink-3">average</p>
      </div>
      <div className="h-48" role="img" aria-label={`Your average per component: ${comp.map((c) => `${c.name} ${fmt(c.raw)}`).join(", ")}`}>
        <ResponsiveContainer>
          <BarChart data={comp} layout="vertical" margin={{ top: 0, right: 12, bottom: 0, left: 8 }}>
            <XAxis type="number" domain={[0, maxMark]} hide />
            <YAxis type="category" dataKey="name" width={92} tick={AXIS} axisLine={false} tickLine={false} />
            <Tooltip
              cursor={{ fill: "var(--paper-deep)" }}
              formatter={(v) => fmt(typeof v === "number" ? v : null)}
              contentStyle={{ background: "var(--paper-light)", border: "2px solid var(--ink)", borderRadius: 12 }}
            />
            <Bar dataKey="avg" radius={[0, 8, 8, 0]} stroke="var(--ink)" strokeWidth={2} animationDuration={1200}>
              {comp.map((c) => (
                <Cell key={c.name} fill={TIER_COLOR[tierFor(c.raw, maxMark)]} />
              ))}
            </Bar>
          </BarChart>
        </ResponsiveContainer>
      </div>
    </section>
  );
}

"use client";
/**
 * The two printed faces of the student ID card. Shared by the CSS card
 * (id-card.tsx) and the WebGL card (id-card-3d.tsx), which photographs them
 * into textures, so both always carry exactly the same information.
 *
 * Without `sheen`/`holo` the faces render as plain print (no moving light):
 * the 3D card adds its own laminate, light and hologram on top.
 */
import { Star, Warning } from "@phosphor-icons/react";
import { type MotionValue, motion } from "framer-motion";
import { fmt, type StudentSummary, TIER_COLOR, tierFor } from "@/lib/marks";

export const W = 300; // card width (CR80 portrait ratio 54 : 85.6)
export const H = Math.round(W * (85.6 / 54));

export type IdCardProps = {
  name: string;
  usn: string;
  photoUrl: string | null;
  programme: string;
  section: string;
  batch: number;
  year: string;
  subject: string;
  summary: StudentSummary;
  maxMark: number;
  best: { labNumber: number; score: number } | null;
};

/* ------------------------------------------------------------------ faces */
export type FaceProps = IdCardProps & { sheen?: MotionValue<string> };

const HOLO_STATIC = "conic-gradient(from 40deg, #f6c1d9, #b9e3f9, #c9f2c7, #fbe6a2, #e3c4f7, #f6c1d9)";

function Laminate({ sheen }: { sheen: FaceProps["sheen"] }) {
  return (
    <>
      {/* punched slot for the clip */}
      <span
        aria-hidden
        className="absolute left-1/2 top-3 z-20 h-2.5 w-14 -translate-x-1/2 rounded-full"
        style={{ background: "#2a2218", boxShadow: "inset 0 1px 2px rgb(0 0 0/.6), 0 1px 0 rgb(255 255 255/.5)" }}
      />
      {/* plastic sheen + edge highlight */}
      {sheen && (
        <motion.span aria-hidden className="pointer-events-none absolute inset-0 z-30 rounded-[18px]" style={{ background: sheen }} />
      )}
      <span
        aria-hidden
        className="pointer-events-none absolute inset-0 z-30 rounded-[18px]"
        style={{ boxShadow: "inset 0 0 0 1.5px rgb(255 255 255 / .55), inset 0 0 0 2.5px rgb(31 26 20 / .12)" }}
      />
    </>
  );
}

export const COLLEGE = { name: "National Institute of Engineering", place: "Mysore", logo: "/brand/nie-logo.png" };
/** NIE's own colours, taken from the crest. */
export const NIE = { navy: "#2b2a66", navyDeep: "#1f1e4d", red: "#b01c1c" };

/**
 * Front, in the college's colours: a navy header with the crest and name, then only
 * who you are (name, section, batch), anchored to the bottom over a navy/red stripe
 * with a holographic seal, like a printed college ID.
 */
export function Front({ name, programme, section, batch, sheen, holo }: FaceProps & { holo?: MotionValue<string> }) {
  const long = name.length > 18;
  return (
    <div className="relative size-full overflow-hidden rounded-[18px] bg-[#fbf8f1] text-left" style={{ color: NIE.navyDeep }}>
      {/* guilloche-style security pattern */}
      <svg aria-hidden className="absolute inset-0 size-full opacity-[0.06]" preserveAspectRatio="none" viewBox="0 0 300 470">
        {Array.from({ length: 16 }, (_, i) => (
          <path
            key={i}
            d={`M-10 ${150 + i * 22} C 60 ${110 + i * 22}, 120 ${200 + i * 22}, 180 ${150 + i * 22} S 280 ${110 + i * 22}, 320 ${160 + i * 22}`}
            fill="none"
            stroke={NIE.navy}
            strokeWidth="1"
          />
        ))}
      </svg>
      {/* the crest as a faint watermark behind the name */}
      {/* biome-ignore lint/performance/noImgElement: printed into a texture; next/image would add a wrapper the printer can't size */}
      <img
        aria-hidden
        src={COLLEGE.logo}
        alt=""
        className="absolute left-1/2 top-[205px] w-[150px] -translate-x-1/2 opacity-[0.07] grayscale"
      />

      {/* header: the college, in its own navy, closed with a red rule */}
      <div className="relative h-[198px] px-6 pt-8 text-center text-white" style={{ background: NIE.navy }}>
        <div
          aria-hidden
          className="absolute inset-0 opacity-[0.12]"
          style={{ background: "radial-gradient(120% 90% at 50% 0%, #ffffff 0%, transparent 60%)" }}
        />
        {/* biome-ignore lint/performance/noImgElement: printed into a texture (see above) */}
        <img src={COLLEGE.logo} alt="" className="relative mx-auto h-[84px] w-auto drop-shadow-[0_3px_6px_rgb(0_0_0/.35)]" />
        <p className="relative mt-2 font-display text-[16px] font-semibold leading-[1.15] tracking-[0.01em]">{COLLEGE.name}</p>
        <p className="relative mt-1 text-[9px] font-semibold uppercase tracking-[0.42em] text-white/70">{COLLEGE.place}</p>
        <div aria-hidden className="absolute inset-x-0 bottom-0 h-[5px]" style={{ background: NIE.red }} />
      </div>

      {/* who */}
      <div className="relative mt-7 px-6 text-center">
        <p className="text-[9.5px] font-bold uppercase tracking-[0.32em]" style={{ color: NIE.red }}>
          Student identity card
        </p>
        <p className={`mt-2.5 font-display font-semibold leading-[1.08] tracking-tight ${long ? "text-[26px]" : "text-[31px]"}`}>{name}</p>
      </div>

      {/* section · batch, anchored to the bottom */}
      <dl className="absolute inset-x-6 bottom-[46px] grid grid-cols-2 gap-3 text-center">
        <Field k="section" v={`${programme} ${section}`} />
        <Field k="batch" v={String(batch)} />
      </dl>

      {/* navy / red stripe with the holographic seal sitting across it */}
      <div aria-hidden className="absolute inset-x-0 bottom-0 h-[18px]">
        <div className="h-[12px]" style={{ background: NIE.navy }} />
        <div className="h-[6px]" style={{ background: NIE.red }} />
      </div>
      <motion.span
        aria-hidden
        className="absolute bottom-[5px] right-5 size-11 rounded-full border-2 border-white/80 shadow-[0_2px_5px_rgb(0_0_0/.3)]"
        data-holo
        style={{ background: holo ?? HOLO_STATIC }}
      >
        <span className="absolute inset-[6px] rounded-full border border-white/70" />
        <span
          className="absolute inset-0 flex items-center justify-center font-display text-[10px] font-bold"
          style={{ color: `${NIE.navy}99` }}
        >
          NIE
        </span>
      </motion.span>

      <Laminate sheen={sheen} />
    </div>
  );
}

export function Back({ subject, summary, maxMark, best, usn, sheen }: FaceProps) {
  const tier = tierFor(summary.average, maxMark);
  const color = TIER_COLOR[tier];
  const pct = summary.average == null ? 0 : summary.average / maxMark;
  const scores = summary.scores;
  const n = Math.max(scores.length, 1);

  return (
    <div className="relative size-full overflow-hidden rounded-[18px] bg-[#fbf7ee] text-left text-ink">
      <div className="ruled absolute inset-0 opacity-50" aria-hidden />
      {/* magnetic stripe, like the back of a real card */}
      <div className="relative mt-9 h-9 w-full" style={{ background: "linear-gradient(180deg,#2b2620,#14110d 60%,#2b2620)" }} />

      <div className="relative px-5 pt-4">
        <p className="text-[9.5px] font-bold uppercase tracking-[0.32em]" style={{ color: NIE.red }}>
          Lab report
        </p>
        <p className="mt-0.5 truncate font-display text-lg font-semibold" style={{ color: NIE.navyDeep }}>
          {subject}
        </p>

        <div className="mt-3 flex items-center gap-4">
          {/* average gauge */}
          <div className="relative size-[92px] shrink-0">
            <svg viewBox="0 0 100 100" className="size-full -rotate-90">
              <circle cx="50" cy="50" r="42" fill="none" stroke="var(--paper-deep)" strokeWidth="10" />
              <circle
                cx="50"
                cy="50"
                r="42"
                fill="none"
                stroke={color}
                strokeWidth="10"
                strokeLinecap="round"
                pathLength={1}
                strokeDasharray="1"
                strokeDashoffset={1 - pct}
              />
              <circle cx="50" cy="50" r="48" fill="none" stroke="var(--ink)" strokeWidth="1.2" />
            </svg>
            <div className="absolute inset-0 flex flex-col items-center justify-center">
              <span className="font-display text-2xl font-semibold leading-none">{fmt(summary.average)}</span>
              <span className="text-[10px] text-ink-3">/ {maxMark} avg</span>
            </div>
          </div>
          <div className="min-w-0 space-y-1.5">
            {summary.star && (
              <span className="flex w-fit items-center gap-1 rounded-full border border-ink bg-marker px-2 py-0.5 text-[11px] font-bold">
                <Star weight="fill" /> all fives
              </span>
            )}
            {summary.hazard && (
              <span className="flex w-fit items-center gap-1 rounded-full border border-ink bg-redpen px-2 py-0.5 text-[11px] font-bold text-primary-foreground">
                <Warning weight="fill" /> needs work
              </span>
            )}
            <p className="text-xs leading-snug text-ink-2">
              {summary.trend == null
                ? "A few more labs and your trend shows up here."
                : summary.trend > 0.25
                  ? `Climbing: +${summary.trend.toFixed(1)} over your recent labs.`
                  : summary.trend < -0.25
                    ? `Dipping: ${summary.trend.toFixed(1)} over your recent labs.`
                    : "Holding steady across your labs."}
            </p>
          </div>
        </div>

        {/* lab-by-lab mini bars */}
        <div className="mt-4">
          <div className="flex h-[70px] items-end gap-[3px] border-b-[1.5px] border-ink" aria-hidden>
            {scores.map((s) => (
              <div key={s.labNumber} className="flex flex-1 flex-col items-center justify-end">
                <div
                  className="w-full rounded-t-[3px] border border-b-0 border-ink/70"
                  title={s.score == null ? (s.present ? `Lab ${s.labNumber}: marks pending` : `Lab ${s.labNumber}: absent`) : undefined}
                  style={
                    s.score != null
                      ? { height: `${Math.max(6, (s.score / maxMark) * 66)}px`, background: TIER_COLOR[tierFor(s.score, maxMark)] }
                      : s.present
                        ? { height: 18, background: "transparent", borderStyle: "dashed", borderColor: "var(--pen-blue)" }
                        : { height: 4, background: "repeating-linear-gradient(45deg,transparent 0 2px,var(--pen-red) 2px 3px)" }
                  }
                />
              </div>
            ))}
          </div>
          <div className="mt-0.5 flex gap-[3px] font-mono text-[8px] text-ink-3" aria-hidden>
            {scores.map((s) => (
              <span key={s.labNumber} className="flex-1 text-center">
                {n > 10 ? (s.labNumber % 2 ? s.labNumber : "") : `L${s.labNumber}`}
              </span>
            ))}
          </div>
        </div>

        <dl className="mt-3 grid grid-cols-3 gap-2 text-center">
          <Stat k="attendance" v={`${summary.attendance.pct}%`} warn={summary.attendance.pct < 75} />
          <Stat k="labs done" v={`${summary.attendance.attended}/${summary.attendance.held}`} />
          <Stat k="best lab" v={best ? `L${best.labNumber}` : "—"} />
        </dl>
      </div>

      <p className="absolute inset-x-5 bottom-[26px] text-[7.5px] leading-snug text-ink-3">
        Marks as recorded in LabLedger for {usn}. Labs are counted by lab number, not date. Questions about a mark? Ask your lab teacher.
      </p>
      <div aria-hidden className="absolute inset-x-0 bottom-0 h-[18px]">
        <div className="h-[6px]" style={{ background: NIE.red }} />
        <div className="h-[12px]" style={{ background: NIE.navy }} />
      </div>
      <Laminate sheen={sheen} />
    </div>
  );
}

/* ------------------------------------------------------------------ bits */
function Field({ k, v }: { k: string; v: string }) {
  return (
    <div className="min-w-0 rounded-xl border-[1.5px] bg-white/70 px-2 py-2" style={{ borderColor: `${NIE.navy}b3` }}>
      <dt className="text-[9px] font-bold uppercase tracking-[0.22em]" style={{ color: NIE.red }}>
        {k}
      </dt>
      <dd className="mt-0.5 truncate font-display text-[21px] font-semibold leading-tight">{v}</dd>
    </div>
  );
}

function Stat({ k, v, warn }: { k: string; v: string; warn?: boolean }) {
  return (
    <div className="rounded-lg border border-ink/70 bg-paper-light py-1.5">
      <dd className={`font-display text-lg font-semibold leading-none ${warn ? "text-redpen" : ""}`}>{v}</dd>
      <dt className="mt-1 text-[8.5px] uppercase tracking-wider text-ink-3">{k}</dt>
    </div>
  );
}

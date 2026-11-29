"use client";
/**
 * Lanyard student ID: a laminated portrait badge hanging from a strap.
 *  - idle: sways gently from the clip (pendulum)
 *  - pointer: tilts toward the cursor, sheen + hologram follow
 *  - click / tap / drag sideways: flips to the performance side
 * The card is a solid object: front and back faces sit either side of an
 * opaque core, and each face is shown only while it faces the viewer
 * (driven by the real rotation), so nothing is ever see-through.
 */
import { ArrowsClockwise, Star, Warning } from "@phosphor-icons/react";
import { animate, motion, useMotionTemplate, useMotionValue, useReducedMotion, useSpring, useTransform } from "framer-motion";
import { useEffect, useMemo, useRef, useState } from "react";
import { fmt, type StudentSummary, TIER_COLOR, tierFor } from "@/lib/marks";

const W = 300; // card width (CR80 portrait ratio 54 : 85.6)
const H = Math.round(W * (85.6 / 54));
const THICK = 3; // px between the faces

type Props = {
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

export function IdCard(props: Props) {
  const reduced = useReducedMotion();
  const zone = useRef<HTMLDivElement>(null);
  const [flipped, setFlipped] = useState(false);

  // pointer → tilt
  const px = useMotionValue(0.5);
  const py = useMotionValue(0.5);
  const tiltX = useSpring(useTransform(py, [0, 1], [9, -9]), { stiffness: 160, damping: 18 });
  const tiltY = useSpring(useTransform(px, [0, 1], [-12, 12]), { stiffness: 160, damping: 18 });
  const flip = useSpring(0, { stiffness: 90, damping: 15, mass: 1.1 });
  const rotateY = useTransform([tiltY, flip], ([a, b]: number[]) => (a ?? 0) + (b ?? 0));

  // which face is towards the viewer, from the real angle
  const frontOn = useTransform(rotateY, (d) => (Math.cos((d * Math.PI) / 180) >= 0 ? 1 : 0));
  const backOn = useTransform(frontOn, (v) => 1 - v);

  // idle pendulum sway from the clip
  const sway = useMotionValue(0);
  useEffect(() => {
    if (reduced) return;
    const a = animate(sway, [-2.2, 2.2], { duration: 3.6, repeat: Infinity, repeatType: "mirror", ease: "easeInOut" });
    return () => a.stop();
  }, [reduced, sway]);

  // light effects
  const sheenX = useTransform(px, [0, 1], ["-30%", "130%"]);
  const sheen = useMotionTemplate`linear-gradient(115deg, transparent 20%, rgb(255 255 255 / .38) ${sheenX}, transparent 80%)`;
  const holoAngle = useTransform(px, [0, 1], [0, 220]);
  const holo = useMotionTemplate`conic-gradient(from ${holoAngle}deg, #f6c1d9, #b9e3f9, #c9f2c7, #fbe6a2, #e3c4f7, #f6c1d9)`;

  const toggle = () =>
    setFlipped((f) => {
      flip.set(f ? 0 : 180);
      return !f;
    });

  return (
    <figure className="mx-auto flex w-full max-w-[360px] flex-col items-center" aria-label="Your student ID card">
      <div
        ref={zone}
        className="relative flex flex-col items-center pt-2"
        style={{ perspective: 1400 }}
        onPointerMove={(e) => {
          const r = zone.current?.getBoundingClientRect();
          if (!r) return;
          px.set((e.clientX - r.left) / r.width);
          py.set((e.clientY - r.top) / r.height);
        }}
        onPointerLeave={() => {
          px.set(0.5);
          py.set(0.5);
        }}
      >
        <motion.div
          className="flex flex-col items-center"
          style={{ rotateZ: sway, transformOrigin: "50% 0%" }}
          initial={{ y: -60, opacity: 0 }}
          animate={{ y: 0, opacity: 1 }}
          transition={{ type: "spring", stiffness: 90, damping: 11, delay: 0.25 }}
        >
          <Lanyard />

          <motion.button
            type="button"
            onClick={toggle}
            aria-pressed={flipped}
            aria-label={flipped ? "Show the front of your ID card" : "Show your performance on the back of the card"}
            className="relative -mt-1 block cursor-pointer rounded-[18px] outline-offset-8"
            style={{ width: W, height: H, rotateX: tiltX, rotateY, transformStyle: "preserve-3d" }}
            drag="x"
            dragConstraints={{ left: 0, right: 0 }}
            dragElastic={0.12}
            onDragEnd={(_, info) => Math.abs(info.offset.x) > 50 && toggle()}
            whileTap={{ scale: 0.985 }}
          >
            {/* opaque core + edge: the card's body */}
            <span
              aria-hidden
              className="absolute inset-0 rounded-[18px]"
              style={{ background: "#e9e2d2", boxShadow: "0 0 0 1px #b9ab8c, 0 24px 40px -18px rgb(60 40 10 / .55)" }}
            />
            {Array.from({ length: THICK }, (_, i) => (
              <span
                key={i}
                aria-hidden
                className="absolute inset-0 rounded-[18px] border border-[#b9ab8c] bg-[#ded4bf]"
                style={{ transform: `translateZ(${i - THICK / 2}px)` }}
              />
            ))}

            <motion.div
              className="absolute inset-0"
              style={{ opacity: frontOn, transform: `translateZ(${THICK / 2 + 0.5}px)`, backfaceVisibility: "hidden" }}
            >
              <Front {...props} sheen={sheen} holo={holo} />
            </motion.div>
            <motion.div
              className="absolute inset-0"
              style={{
                opacity: backOn,
                transform: `rotateY(180deg) translateZ(${THICK / 2 + 0.5}px)`,
                backfaceVisibility: "hidden",
              }}
            >
              <Back {...props} sheen={sheen} />
            </motion.div>
          </motion.button>
        </motion.div>
      </div>
      <figcaption className="mt-5 flex items-center gap-1.5 font-hand text-lg text-ink-3">
        <ArrowsClockwise weight="bold" className="size-4" /> {flipped ? "tap to see the front" : "tap or swipe to see your marks"}
      </figcaption>
    </figure>
  );
}

/* ------------------------------------------------------------------ lanyard */
function Lanyard() {
  return (
    <div aria-hidden className="relative flex flex-col items-center" style={{ width: 80 }}>
      {/* strap rising out of view */}
      <div
        className="relative h-24 w-7 overflow-hidden border-x border-ink/40"
        style={{
          background: "linear-gradient(90deg, #8f2f20, var(--pen-red) 30%, #c6533d 50%, var(--pen-red) 70%, #8f2f20)",
          maskImage: "linear-gradient(to bottom, transparent, black 35%)",
        }}
      >
        <span
          className="absolute left-1/2 top-1 -translate-x-1/2 whitespace-nowrap font-mono text-[7px] font-bold tracking-[0.3em] text-paper-light/85"
          style={{ writingMode: "vertical-rl" }}
        >
          LABLEDGER·LABLEDGER
        </span>
      </div>
      {/* metal clip */}
      <svg viewBox="0 0 40 46" className="-mt-0.5 h-[46px] w-10">
        <defs>
          <linearGradient id="metal" x1="0" x2="1">
            <stop offset="0" stopColor="#7c7f86" />
            <stop offset=".45" stopColor="#e7e9ee" />
            <stop offset=".6" stopColor="#b6bac2" />
            <stop offset="1" stopColor="#6d7077" />
          </linearGradient>
        </defs>
        <rect x="12" y="0" width="16" height="10" rx="2" fill="url(#metal)" stroke="#1f1a14" strokeWidth="1" />
        <path d="M14 10h12v12a6 6 0 0 1-12 0z" fill="url(#metal)" stroke="#1f1a14" strokeWidth="1" />
        <path d="M20 26v8a6 6 0 0 1-6 6h-1" fill="none" stroke="url(#metal)" strokeWidth="3.4" strokeLinecap="round" />
        <path d="M20 26v8a6 6 0 0 1-6 6h-1" fill="none" stroke="#1f1a14" strokeWidth="0.8" strokeLinecap="round" />
        <circle cx="20" cy="16" r="2" fill="#1f1a14" opacity=".5" />
      </svg>
    </div>
  );
}

/* ------------------------------------------------------------------ faces */
type FaceProps = Props & { sheen: ReturnType<typeof useMotionTemplate> };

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
      <motion.span aria-hidden className="pointer-events-none absolute inset-0 z-30 rounded-[18px]" style={{ background: sheen }} />
      <span
        aria-hidden
        className="pointer-events-none absolute inset-0 z-30 rounded-[18px]"
        style={{ boxShadow: "inset 0 0 0 1.5px rgb(255 255 255 / .55), inset 0 0 0 2.5px rgb(31 26 20 / .12)" }}
      />
    </>
  );
}

function Front({
  name,
  usn,
  photoUrl,
  programme,
  section,
  batch,
  year,
  subject,
  sheen,
  holo,
}: FaceProps & { holo: ReturnType<typeof useMotionTemplate> }) {
  const initials = name
    .split(" ")
    .map((p) => p[0])
    .slice(0, 2)
    .join("");
  const session = academicYear();

  return (
    <div className="relative size-full overflow-hidden rounded-[18px] bg-[#fbf7ee] text-left text-ink">
      {/* guilloche-style security pattern */}
      <svg aria-hidden className="absolute inset-0 size-full opacity-[0.07]" preserveAspectRatio="none" viewBox="0 0 300 470">
        {Array.from({ length: 16 }, (_, i) => (
          <path
            key={i}
            d={`M-10 ${150 + i * 22} C 60 ${110 + i * 22}, 120 ${200 + i * 22}, 180 ${150 + i * 22} S 280 ${110 + i * 22}, 320 ${160 + i * 22}`}
            fill="none"
            stroke="var(--pen-blue)"
            strokeWidth="1"
          />
        ))}
      </svg>

      {/* header band */}
      <div className="relative h-[118px] px-5 pt-8 text-primary-foreground" style={{ background: "var(--grad-ink)" }}>
        <div className="flex items-center gap-2.5">
          <Crest />
          <div className="leading-tight">
            <p className="font-display text-lg font-semibold">LabLedger</p>
            <p className="text-[10px] uppercase tracking-[0.22em] text-primary-foreground/75">Student identity card</p>
          </div>
        </div>
        <span className="absolute bottom-2.5 right-4 font-mono text-[10px] tracking-wider text-marker">{session}</span>
        <svg aria-hidden viewBox="0 0 300 16" preserveAspectRatio="none" className="absolute -bottom-px left-0 h-4 w-full">
          <path d="M0 16V8q75-10 150 0t150 0v8z" fill="#fbf7ee" />
        </svg>
      </div>

      {/* photo */}
      <div className="relative -mt-9 flex justify-center">
        <div className="relative rotate-[-1.5deg] rounded-[10px] border-[3px] border-[#fbf7ee] bg-[#fbf7ee] shadow-[0_6px_14px_-6px_rgb(60_40_10/.5)]">
          <div className="h-[118px] w-[96px] overflow-hidden rounded-[7px] ring-1 ring-ink/30">
            {photoUrl ? (
              // biome-ignore lint/performance/noImgElement: user photo from storage, sized by CSS
              <img src={photoUrl} alt="" className="size-full object-cover" />
            ) : (
              <div
                className="relative flex size-full items-end justify-center overflow-hidden"
                style={{ background: "var(--grad-sunrise)" }}
              >
                {/* silhouette placeholder until a real photo is added */}
                <svg aria-hidden viewBox="0 0 96 118" className="absolute inset-0 size-full text-ink/25">
                  <circle cx="48" cy="46" r="20" fill="currentColor" />
                  <path d="M10 118c4-30 20-42 38-42s34 12 38 42z" fill="currentColor" />
                </svg>
                <span className="relative mb-1.5 font-display text-sm font-semibold text-ink/70">{initials}</span>
              </div>
            )}
          </div>
        </div>
        {/* hologram sticker overlapping the photo corner */}
        <motion.span
          aria-hidden
          className="absolute right-[78px] top-[86px] size-9 rounded-full border border-white/70 shadow-[0_1px_3px_rgb(0_0_0/.25)]"
          style={{ background: holo }}
        >
          <span className="absolute inset-[7px] rounded-full border border-white/70" />
          <span className="absolute inset-0 flex items-center justify-center font-display text-[9px] font-bold text-ink/55">LL</span>
        </motion.span>
      </div>

      {/* identity */}
      <div className="relative mt-3 px-5 text-center">
        <p className="font-display text-[22px] font-semibold leading-tight">{name}</p>
        <p className="mt-1 inline-block rounded-md bg-ink px-2.5 py-0.5 font-mono text-[15px] font-semibold tracking-[0.18em] text-marker">
          {usn}
        </p>
      </div>

      <dl className="relative mx-5 mt-3.5 grid grid-cols-3 gap-2 border-y border-dashed border-ink/25 py-2.5 text-center">
        <Field k="programme" v={programme} />
        <Field k="sec · batch" v={`${section} · ${batch}`} />
        <Field k="year" v={year.replace(" year", "")} />
      </dl>

      <div className="relative mx-5 mt-3 flex items-center justify-between gap-2">
        <span className="truncate rounded-full border border-ink/60 bg-paper px-2.5 py-0.5 text-[11px] font-semibold">{subject}</span>
        <span className="shrink-0 text-[9px] uppercase tracking-[0.14em] text-ink-3">valid till Jul {Number(session.slice(0, 4)) + 1}</span>
      </div>

      {/* signature + barcode */}
      <div className="absolute inset-x-5 bottom-4 flex items-end justify-between gap-3">
        <div className="min-w-0">
          <p className="-rotate-3 truncate font-hand text-2xl leading-none text-pen">
            {name.split(" ")[0]} {name.split(" ")[1]?.[0]}.
          </p>
          <p className="mt-1 border-t border-ink/40 pt-0.5 text-[8px] uppercase tracking-widest text-ink-3">holder&apos;s signature</p>
        </div>
        <Barcode value={usn} />
      </div>

      <Laminate sheen={sheen} />
    </div>
  );
}

function Back({ subject, summary, maxMark, best, usn, sheen }: FaceProps) {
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
        <p className="font-hand text-xl leading-none text-redpen">lab report</p>
        <p className="truncate font-display text-lg font-semibold">{subject}</p>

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

      <p className="absolute inset-x-5 bottom-3.5 text-[7.5px] leading-snug text-ink-3">
        Marks as recorded in LabLedger for {usn}. Labs are counted by lab number, not date. Questions about a mark? Ask your lab teacher.
      </p>
      <Laminate sheen={sheen} />
    </div>
  );
}

/* ------------------------------------------------------------------ bits */
function Field({ k, v }: { k: string; v: string }) {
  return (
    <div className="min-w-0">
      <dt className="text-[8.5px] uppercase tracking-[0.16em] text-ink-3">{k}</dt>
      <dd className="truncate text-[13px] font-semibold">{v}</dd>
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

function Crest() {
  return (
    <svg aria-hidden viewBox="0 0 40 44" className="h-11 w-10 shrink-0">
      <path d="M20 2l16 6v12c0 11-7 18-16 22C11 38 4 31 4 20V8z" fill="var(--marker)" stroke="#1f1a14" strokeWidth="1.5" />
      <path d="M11 16q4.5-2 9 1 4.5-3 9-1v12q-4.5-2-9 1-4.5-3-9-1z" fill="#fbf7ee" stroke="#1f1a14" strokeWidth="1.2" />
      <path d="M20 17v12" stroke="#1f1a14" strokeWidth="1.2" />
      <path d="M20 6l1.2 2.4 2.6.4-1.9 1.8.5 2.6-2.4-1.3-2.4 1.3.5-2.6-1.9-1.8 2.6-.4z" fill="#1f1a14" />
    </svg>
  );
}

/** Deterministic Code-39-style bars from the USN (decorative, not scannable). */
function Barcode({ value }: { value: string }) {
  const bars = useMemo(() => {
    const out: { x: number; w: number }[] = [];
    let x = 0;
    for (const ch of `*${value}*`) {
      const c = ch.charCodeAt(0);
      for (let i = 0; i < 5; i++) {
        const w = (c >> i) & 1 ? 2.4 : 1;
        out.push({ x, w });
        x += w + ((c >> (i + 2)) & 1 ? 2 : 1.1);
      }
      x += 1.6;
    }
    return { out, width: x };
  }, [value]);
  return (
    <div className="shrink-0 text-center">
      <svg viewBox={`0 0 ${bars.width} 30`} className="h-8 w-[120px]" preserveAspectRatio="none" aria-hidden>
        {bars.out.map((b, i) => (
          <rect key={i} x={b.x} y="0" width={b.w} height="30" fill="#1f1a14" />
        ))}
      </svg>
      <p className="font-mono text-[8px] tracking-[0.3em] text-ink-2">{value}</p>
    </div>
  );
}

function academicYear() {
  const d = new Date();
  const y = d.getMonth() >= 6 ? d.getFullYear() : d.getFullYear() - 1;
  return `${y}–${String((y + 1) % 100).padStart(2, "0")}`;
}

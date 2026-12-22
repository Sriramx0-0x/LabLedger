/**
 * Our own terminal tile: a slanted pen-blue tile with a ">_" prompt.
 * Drawn for LabLedger (not any product's logo). Used by the code runner
 * loader and by the page loader shown between tabs (src/components/shell/nav-loader.tsx).
 *
 * motion="float": the tile drifts, ">" draws in, "_" blinks (code runner).
 * motion="bounce": the tile hops and squashes on landing, ">" draws in, then
 * "_" fills left to right, both reset (page loader).
 *
 * All motion is CSS keyframes in src/styles/animations.css, transform/opacity
 * and stroke offset only, and it all stops under prefers-reduced-motion.
 * No hooks, so it also renders as a Server Component.
 */
import { cn } from "@/lib/utils";

const TILE = "M19 6h46a4 4 0 0 1 3.9 4.9l-9.4 40.2A4 4 0 0 1 55.6 54H7a4 4 0 0 1-3.9-4.9l9.4-40.2A4 4 0 0 1 16.4 6z";

// tone="blue": fixed pen blue with white symbols (white on it is 5.9:1).
// tone="ink": the theme's ink with paper symbols, so it flips in dark mode (16:1 both ways).
const TONES = {
  blue: { tile: "#2f62a8", mark: "#ffffff" },
  ink: { tile: "var(--ink)", mark: "var(--paper)" },
} as const;

export function TerminalTile({
  size = 72,
  motion = "float",
  tone = "blue",
}: {
  size?: number;
  motion?: "float" | "bounce";
  tone?: keyof typeof TONES;
}) {
  const { tile, mark } = TONES[tone];
  // A fixed id is fine: the clip path is identical in every copy, so a duplicate id points at the same shape.
  const clip = `term-clip-${motion}`;
  return (
    <div className={cn("relative", motion === "bounce" && "term--bounce")} style={{ width: size, height: size * 0.95 }} aria-hidden>
      <svg viewBox="0 0 72 68" width={size} height={size * 0.95} className="term-tile block overflow-visible">
        <defs>
          <clipPath id={clip}>
            <path d={TILE} />
          </clipPath>
        </defs>
        {/* tile */}
        <path d={TILE} fill={tile} />
        {/* a lighter top edge so it reads as a solid object, not a flat shape */}
        <path d="M17 8.5h47" stroke="color-mix(in oklab, white 35%, transparent)" strokeWidth="2" strokeLinecap="round" />
        <g clipPath={`url(#${clip})`}>
          <rect
            className="term-shine"
            x="0"
            y="0"
            width="16"
            height="60"
            fill="color-mix(in oklab, white 22%, transparent)"
            style={{ transformBox: "fill-box" }}
          />
        </g>
        {/* the prompt */}
        <path
          className="term-chevron"
          d="M21 19l12 11-16 11"
          fill="none"
          stroke={mark}
          strokeWidth="5"
          strokeLinecap="round"
          strokeLinejoin="round"
        />
        <rect
          className="term-caret"
          x="33"
          y="38"
          width="15"
          height="4.5"
          rx="2.25"
          fill={mark}
          style={{ transformBox: "fill-box", transformOrigin: "left center" }}
        />
      </svg>
      {/* soft shadow under the tile, shrinks as the tile rises */}
      <span className="term-shadow absolute -bottom-2 left-[18%] block h-2 w-[64%] rounded-full bg-ink/60 blur-[3px]" />
    </div>
  );
}

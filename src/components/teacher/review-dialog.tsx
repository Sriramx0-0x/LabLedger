"use client";
/**
 * The teacher's check for marks the readers weren't certain about.
 * Steps through every flagged sheet: photo zoomed to the mark, why it was
 * flagged, what each reader saw, then Accept · Edit · Ask to retake.
 * Keyboard: 0–5 picks a mark, Enter confirms, R asks for a retake.
 */
import { ArrowsOut, Camera, Check, MagnifyingGlassPlus, X } from "@phosphor-icons/react";
import { AnimatePresence, motion } from "framer-motion";
import { useRouter } from "next/navigation";
import { useEffect, useState, useTransition } from "react";
import { toast } from "sonner";
import { reviewSheet } from "@/app/actions/teacher";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import type { ReviewItem } from "@/lib/batch";
import { cn } from "@/lib/utils";

export type QueueItem = ReviewItem & { name: string; usn: string; labNumber: number };

export function ReviewDialog({ queue, maxMark, onClose }: { queue: QueueItem[]; maxMark: number; onClose: () => void }) {
  const [i, setI] = useState(0);
  const [done, setDone] = useState(0);
  const item = queue[i];
  const router = useRouter();

  const next = () => {
    setDone((d) => d + 1);
    if (i + 1 < queue.length) setI(i + 1);
    else {
      router.refresh();
      onClose();
    }
  };

  return (
    <Dialog open onOpenChange={(o) => !o && (router.refresh(), onClose())}>
      <DialogContent className="max-h-[92dvh] overflow-y-auto sm:max-w-4xl" data-lenis-prevent>
        <DialogHeader>
          <p className="flex items-center justify-between pr-10 text-xs font-bold uppercase tracking-wider text-ink-3">
            <span>Check a mark</span>
            <span>
              {Math.min(i + 1, queue.length)} of {queue.length}
              {done > 0 && ` · ${done} done`}
            </span>
          </p>
          <DialogTitle>
            {item?.name} · <span className="italic text-pen">Lab {item?.labNumber}</span>{" "}
            <span className="text-ink-3">{item?.kind === "RECORD" ? "record" : "test"}</span>
          </DialogTitle>
          <DialogDescription className="font-mono">{item?.usn}</DialogDescription>
        </DialogHeader>
        <AnimatePresence mode="wait">
          {item && <ReviewBody key={item.sheetId} item={item} maxMark={maxMark} onDone={next} />}
        </AnimatePresence>
      </DialogContent>
    </Dialog>
  );
}

function ReviewBody({ item, maxMark, onDone }: { item: QueueItem; maxMark: number; onDone: () => void }) {
  const [mark, setMark] = useState<number | null>(item.guess != null && Number.isInteger(item.guess) ? item.guess : null);
  const [whole, setWhole] = useState(!item.focus);
  const [retake, setRetake] = useState(false);
  const [note, setNote] = useState("");
  const [pending, start] = useTransition();
  const edited = mark !== item.guess;

  const act = (action: "accept" | "edit" | "reject") =>
    start(async () => {
      const r = await reviewSheet({ sheetId: item.sheetId, action, mark: mark ?? undefined, note: note || undefined });
      if (!r.ok) {
        toast.error(r.error);
        return;
      }
      toast.success(
        action === "reject"
          ? `${item.name.split(" ")[0]} will be asked to retake`
          : `Saved ${mark} / ${maxMark} for ${item.name.split(" ")[0]}`,
      );
      onDone();
    });

  useEffect(() => {
    const key = (e: KeyboardEvent) => {
      if ((e.target as HTMLElement).closest("textarea, input")) return;
      if (/^[0-9]$/.test(e.key) && Number(e.key) <= maxMark) setMark(Number(e.key));
      if (e.key === "Enter" && mark != null && !pending) act(edited ? "edit" : "accept");
      if (e.key.toLowerCase() === "r") setRetake(true);
    };
    window.addEventListener("keydown", key);
    return () => window.removeEventListener("keydown", key);
  });

  const box = whole ? null : item.focus;
  const cx = box ? box.x + box.w / 2 : 0.5;
  const cy = box ? box.y + box.h / 2 : 0.5;
  const zoom = box ? Math.min(5, Math.max(1.6, 0.45 / Math.max(box.w, 0.02))) : 1;

  return (
    <motion.div
      initial={{ opacity: 0, x: 24 }}
      animate={{ opacity: 1, x: 0 }}
      exit={{ opacity: 0, x: -24 }}
      transition={{ type: "spring", stiffness: 300, damping: 30 }}
      className="grid gap-6 md:grid-cols-[1.2fr_1fr]"
    >
      {/* the photo, zoomed to the mark */}
      <div>
        <div className="relative aspect-[4/3] overflow-hidden rounded-xl border-2 border-ink bg-ink">
          <div
            className="absolute left-1/2 top-1/2 transition-transform duration-500 ease-[var(--ease-out)]"
            style={{ width: `${zoom * 100}%`, transform: `translate(${-cx * 100}%, ${-cy * 100}%)` }}
          >
            {/* biome-ignore lint/performance/noImgElement: authenticated photo from our own route, sized by CSS */}
            <img
              src={`/api/sheets/${item.sheetId}/image`}
              alt={item.kind === "RECORD" ? "Record index page" : "Test sheet"}
              className="block w-full"
            />
            {item.focus && (
              <span
                aria-hidden
                className="absolute rounded-md border-[3px] border-marker shadow-[0_0_0_9999px_rgb(31_26_20/0.35)]"
                style={{
                  left: `${(item.focus.x - 0.01) * 100}%`,
                  top: `${(item.focus.y - 0.01) * 100}%`,
                  width: `${(item.focus.w + 0.02) * 100}%`,
                  height: `${(item.focus.h + 0.02) * 100}%`,
                }}
              />
            )}
          </div>
        </div>
        {item.focus && (
          <button
            type="button"
            onClick={() => setWhole((w) => !w)}
            className="ink-link mt-2 inline-flex cursor-pointer items-center gap-1.5 text-sm font-medium text-ink-2"
          >
            {whole ? <MagnifyingGlassPlus weight="bold" /> : <ArrowsOut weight="bold" />}{" "}
            {whole ? "Zoom to the mark" : "Show the whole photo"}
          </button>
        )}
      </div>

      {/* why, what was read, decide */}
      <div className="flex flex-col gap-4">
        <section className="rounded-xl bg-marker/35 p-3">
          <h3 className="text-xs font-bold uppercase tracking-wider text-ink-2">Why it needs you</h3>
          <ul className="mt-1.5 space-y-1 text-sm">
            {item.reasons.length ? item.reasons.map((r) => <li key={r}>• {r}</li>) : <li>• Flagged for a manual check.</li>}
          </ul>
        </section>
        {item.seen.length > 0 && (
          <section>
            <h3 className="text-xs font-bold uppercase tracking-wider text-ink-2">What the readers saw</h3>
            <ul className="mt-1.5 space-y-1 font-mono text-xs text-ink-2">
              {item.seen.map((s) => (
                <li key={s.reader + s.text}>
                  <span className="font-sans font-semibold text-ink">{s.reader}:</span> {s.text}
                </li>
              ))}
            </ul>
          </section>
        )}

        <fieldset>
          <legend className="mb-2 text-sm font-semibold">Mark out of {maxMark}</legend>
          <div className="flex gap-2">
            {Array.from({ length: maxMark + 1 }, (_, n) => (
              <button
                key={n}
                type="button"
                aria-pressed={mark === n}
                onClick={() => setMark(n)}
                className={cn(
                  "h-12 flex-1 cursor-pointer rounded-xl border-2 border-ink font-display text-xl font-semibold transition-all duration-150 ease-[var(--ease-spring)] hover:-translate-y-0.5",
                  mark === n ? "scale-105 bg-pen text-primary-foreground shadow-[2px_2px_0_var(--ink)]" : "bg-paper-light",
                  item.guess === n && mark !== n && "ring-2 ring-marker ring-offset-1",
                )}
              >
                {n}
              </button>
            ))}
          </div>
          {item.guess != null && <p className="mt-1.5 text-xs text-ink-3">Readers' best guess: {item.guess} (outlined)</p>}
        </fieldset>

        {retake ? (
          <div className="space-y-2">
            <textarea
              value={note}
              onChange={(e) => setNote(e.target.value)}
              maxLength={200}
              rows={2}
              placeholder="Optional note to the student, e.g. 'Photo is blurry, retake in better light'"
              className="w-full resize-none rounded-xl border-2 border-ink/80 bg-paper-light px-3 py-2 text-sm outline-none focus-visible:shadow-[3px_3px_0_var(--pen-blue)]"
            />
            <div className="flex gap-2">
              <Button variant="outline" className="flex-1" onClick={() => setRetake(false)} disabled={pending}>
                Back
              </Button>
              <Button variant="destructive" className="flex-1" onClick={() => act("reject")} disabled={pending}>
                <Camera weight="bold" /> Ask to retake
              </Button>
            </div>
          </div>
        ) : (
          <div className="flex flex-wrap gap-2">
            <Button size="lg" className="flex-1" disabled={mark == null || pending} onClick={() => act(edited ? "edit" : "accept")}>
              <Check weight="bold" /> {mark == null ? "Pick a mark" : edited ? `Save ${mark}` : `Accept ${mark}`}
            </Button>
            <Button size="lg" variant="outline" onClick={() => setRetake(true)} disabled={pending}>
              <X weight="bold" /> Retake
            </Button>
          </div>
        )}
        <p className="text-[11px] text-ink-3">Keys: 0–{maxMark} pick · Enter save · R retake. Every decision is logged.</p>
      </div>
    </motion.div>
  );
}

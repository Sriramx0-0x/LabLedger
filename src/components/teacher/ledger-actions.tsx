"use client";
import { Broadcast, DownloadSimple, Play, UploadSimple } from "@phosphor-icons/react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useRef, useState, useTransition } from "react";
import { toast } from "sonner";
import { startLab } from "@/app/actions/teacher";
import { Button, buttonVariants } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle, DialogTrigger } from "@/components/ui/dialog";
import { cn } from "@/lib/utils";

export function LedgerActions({
  subjectId,
  batchId,
  nextLab,
  labCount,
  heldLabs,
  live,
  exportHref,
  returnTo,
}: {
  subjectId: string;
  batchId: string;
  nextLab: number;
  labCount: number;
  heldLabs: number[];
  live: { id: string; labNumber: number } | null;
  exportHref: string;
  returnTo: string;
}) {
  const [lab, setLab] = useState(nextLab);
  const [pending, start] = useTransition();
  const fileRef = useRef<HTMLInputElement>(null);
  const router = useRouter();

  async function importCsv(file: File) {
    const fd = new FormData();
    fd.set("file", file);
    fd.set("subject", subjectId);
    fd.set("batch", batchId);
    const res = await fetch("/api/import", { method: "POST", body: fd });
    const data = (await res.json()) as { updated?: number; error?: string; skipped?: string[] };
    if (!res.ok) toast.error(data.error ?? "Import failed");
    else {
      toast.success(`Imported ${data.updated} entries${data.skipped?.length ? `, skipped ${data.skipped.length} unknown USNs` : ""}`);
      router.refresh();
    }
  }

  return (
    <>
      {live ? (
        <Link href={`/teacher/session/${live.id}`} className={buttonVariants({ size: "lg", variant: "destructive" })}>
          <Broadcast weight="bold" className="animate-pulse" /> Lab {live.labNumber} is live: show QR
        </Link>
      ) : (
        <Dialog>
          <DialogTrigger render={<Button size="lg" />}>
            <Play weight="fill" /> Start Lab {nextLab}
          </DialogTrigger>
          <DialogContent>
            <DialogHeader>
              <DialogTitle>Open a lab</DialogTitle>
              <DialogDescription>
                Students scan the QR to mark attendance and send in their sheets. The lab stays open only while the QR screen is open.
              </DialogDescription>
            </DialogHeader>
            <form action={(fd) => start(() => startLab(fd))} className="space-y-5">
              <input type="hidden" name="subjectId" value={subjectId} />
              <input type="hidden" name="batchId" value={batchId} />
              <input type="hidden" name="labNumber" value={lab} />
              <fieldset>
                <legend className="mb-3 text-sm font-semibold">Lab number</legend>
                <div className="grid grid-cols-6 gap-2">
                  {Array.from({ length: labCount }, (_, i) => i + 1).map((n) => {
                    const held = heldLabs.includes(n);
                    return (
                      <button
                        key={n}
                        type="button"
                        onClick={() => setLab(n)}
                        aria-pressed={lab === n}
                        className={cn(
                          "relative h-11 cursor-pointer rounded-lg border-2 border-ink font-display text-lg font-semibold transition-all duration-200 ease-[var(--ease-spring)] hover:-translate-y-0.5",
                          lab === n ? "scale-105 bg-pen text-primary-foreground shadow-[2px_2px_0_var(--ink)]" : "bg-paper-light",
                          held && lab !== n && "bg-paper-deep text-ink-3",
                        )}
                      >
                        {n}
                        {held && <span className="absolute -right-1 -top-1 size-2.5 rounded-full border border-ink bg-moss" />}
                      </button>
                    );
                  })}
                </div>
                <p className="mt-3 font-hand text-lg text-ink-2">
                  {heldLabs.includes(lab)
                    ? `Lab ${lab} was already held. Re-opening lets late students submit.`
                    : `Lab ${lab} hasn't been held yet.`}
                </p>
              </fieldset>
              <Button type="submit" size="lg" className="w-full" disabled={pending}>
                {pending ? "Opening…" : `Open Lab ${lab} and show QR`}
              </Button>
            </form>
          </DialogContent>
        </Dialog>
      )}
      <a href={exportHref} className={buttonVariants({ variant: "outline", size: "lg" })} download>
        <DownloadSimple weight="bold" /> Export CSV
      </a>
      <Button variant="outline" size="lg" onClick={() => fileRef.current?.click()}>
        <UploadSimple weight="bold" /> Import CSV
      </Button>
      <input
        ref={fileRef}
        type="file"
        accept=".csv,text/csv"
        className="sr-only"
        tabIndex={-1}
        aria-hidden
        onChange={(e) => {
          const f = e.target.files?.[0];
          if (f) void importCsv(f);
          e.target.value = "";
        }}
      />
    </>
  );
}

"use client";
/** Teacher edits one student's lab entry. Every change is written to the audit log. */
import { Camera, Code, Globe } from "@phosphor-icons/react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useActionState, useEffect } from "react";
import { toast } from "sonner";
import { type EntryState, updateEntry } from "@/app/actions/teacher";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import type { LedgerCell, LedgerRow } from "@/lib/batch";
import { MARK_FIELDS, MARK_LABELS } from "@/lib/marks";

export function EntryDialog({
  row,
  lab,
  cell,
  maxMark,
  onClose,
}: {
  row: LedgerRow;
  lab: { id: string; labNumber: number; locked?: boolean };
  cell?: LedgerCell;
  maxMark: number;
  onClose: () => void;
}) {
  const [state, action, pending] = useActionState<EntryState, FormData>(updateEntry, undefined);
  const router = useRouter();

  useEffect(() => {
    if (state?.ok) {
      toast.success(`Saved Lab ${lab.labNumber} for ${row.name.split(" ")[0]}`);
      router.refresh();
      onClose();
    }
  }, [state, lab.labNumber, row.name, router, onClose]);

  return (
    <Dialog open onOpenChange={(o) => !o && onClose()}>
      <DialogContent>
        <DialogHeader>
          <p className="font-mono text-sm text-ink-3">{row.usn}</p>
          <DialogTitle>
            {row.name}, Lab {lab.labNumber}
          </DialogTitle>
          <DialogDescription>
            {lab.locked
              ? "This lab's marks are locked, so they can't be changed here."
              : `Each mark is a whole number out of ${maxMark}. Leave a box blank if there's no mark yet.`}
          </DialogDescription>
        </DialogHeader>
        <form action={action} className="space-y-5" data-focus-zone>
          {/* a disabled fieldset turns every input off at once while the lab is locked */}
          <fieldset disabled={lab.locked} className="space-y-5 disabled:opacity-60">
            <input type="hidden" name="sessionId" value={lab.id} />
            <input type="hidden" name="studentId" value={row.id} />
            <label className="flex cursor-pointer items-center gap-3 rounded-xl border border-ink/15 bg-paper p-3">
              <input type="hidden" name="present" value="off" />
              <input
                type="checkbox"
                name="present"
                value="on"
                defaultChecked={cell?.present ?? false}
                className="size-5 accent-[var(--pen-blue)]"
              />
              <span className="font-semibold">Present for this lab</span>
            </label>
            <div className="grid grid-cols-2 gap-3">
              {MARK_FIELDS.map((f) => {
                const L = MARK_LABELS[f];
                const Icon = L.source === "photo" ? Camera : L.source === "code" ? Code : Globe;
                const code = f === "codeMark";
                return (
                  <label key={f} className="block">
                    <span className="mb-1.5 flex items-center gap-1.5 text-xs font-semibold text-ink-2">
                      <Icon weight="bold" /> {L.long}
                    </span>
                    <input
                      name={f}
                      inputMode={code ? "decimal" : "numeric"}
                      defaultValue={cell?.[f] ?? ""}
                      pattern={code ? "[0-9]+(\\.[0-9])?" : "[0-9]*"}
                      title={code ? `A number from 0 to ${maxMark}, one decimal allowed` : `A whole number from 0 to ${maxMark}`}
                      className="h-12 w-full rounded-xl border border-ink/15 bg-paper-light px-3 text-center font-display text-2xl font-semibold outline-none transition-shadow focus-visible:shadow-card"
                    />
                  </label>
                );
              })}
            </div>
            <Link
              href={`/teacher/session/${lab.id}/code/${row.id}`}
              className="inline-flex min-h-11 items-center gap-1.5 text-sm font-semibold text-pen underline underline-offset-4"
            >
              <Code weight="bold" aria-hidden /> See their C program, submits and mistakes
            </Link>
            <label className="block">
              <span className="mb-1.5 block text-xs font-semibold text-ink-2">
                Reason for the change (kept in the audit log; required when you change the C program mark)
              </span>
              <input
                name="reason"
                maxLength={200}
                placeholder="e.g. rechecked the record book"
                className="h-11 w-full rounded-xl border border-ink/15 bg-paper-light px-3 outline-none focus-visible:shadow-card"
              />
            </label>
          </fieldset>
          {state?.error && <p className="text-sm text-redpen">{state.error}</p>}
          <div className="flex gap-3">
            <Button type="button" variant="outline" className="flex-1" onClick={onClose}>
              Cancel
            </Button>
            <Button type="submit" className="flex-1" disabled={pending || lab.locked}>
              {pending ? "Saving…" : "Save"}
            </Button>
          </div>
        </form>
      </DialogContent>
    </Dialog>
  );
}

"use client";
/**
 * Lock / unlock one lab's marks. Locking is for when marks are final (e.g. sent
 * to the college portal): after it, nothing in the lab can change. Only an admin
 * can unlock, and must say why; both are written to the append-only audit log.
 */
import { LockSimple, LockSimpleOpen } from "@phosphor-icons/react";
import { useRouter } from "next/navigation";
import { useActionState, useEffect } from "react";
import { toast } from "sonner";
import { type LockState, lockLab, unlockLab } from "@/app/actions/teacher";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from "@/components/ui/dialog";

export type LabInfo = { id: string; labNumber: number; live: boolean; locked: boolean };

export function LabDialog({ lab, canUnlock, onClose }: { lab: LabInfo; canUnlock: boolean; onClose: () => void }) {
  const [state, action, pending] = useActionState<LockState, FormData>(lab.locked ? unlockLab : lockLab, undefined);
  const router = useRouter();

  useEffect(() => {
    if (state?.ok) {
      toast.success(lab.locked ? `Lab ${lab.labNumber} unlocked` : `Lab ${lab.labNumber} marks locked`);
      router.refresh();
      onClose();
    }
  }, [state, lab.locked, lab.labNumber, router, onClose]);

  return (
    <Dialog open onOpenChange={(o) => !o && onClose()}>
      <DialogContent>
        <DialogHeader>
          <DialogTitle className="flex items-center gap-2">
            {lab.locked ? <LockSimple weight="bold" aria-hidden /> : <LockSimpleOpen weight="bold" aria-hidden />}
            Lab {lab.labNumber}
          </DialogTitle>
          <DialogDescription>
            {lab.live
              ? "This lab is running. End it before locking its marks."
              : lab.locked
                ? "Marks are locked: nobody can change them. Unlocking is logged with your reason."
                : "Lock the marks once they're final. After that nobody can change them without an admin."}
          </DialogDescription>
        </DialogHeader>

        <form action={action} className="space-y-4" data-focus-zone>
          <input type="hidden" name="sessionId" value={lab.id} />
          {lab.locked && canUnlock && (
            <label className="block">
              <span className="mb-1.5 block text-xs font-semibold text-ink-2">Why unlock? (saved in the audit log)</span>
              <input
                name="reason"
                required
                minLength={5}
                maxLength={200}
                className="h-11 w-full rounded-xl border border-ink/15 bg-paper-light px-3 outline-none focus-visible:shadow-card"
              />
            </label>
          )}
          {lab.locked && !canUnlock && <p className="text-sm text-ink-2">Only an admin can unlock a lab.</p>}
          {state?.error && <p className="text-sm text-redpen">{state.error}</p>}
          <div className="flex gap-3">
            <Button type="button" variant="outline" className="flex-1" onClick={onClose}>
              Close
            </Button>
            {!lab.live && (!lab.locked || canUnlock) && (
              <Button type="submit" className="flex-1" disabled={pending}>
                {pending ? "Saving…" : lab.locked ? "Unlock marks" : "Lock marks"}
              </Button>
            )}
          </div>
        </form>
      </DialogContent>
    </Dialog>
  );
}

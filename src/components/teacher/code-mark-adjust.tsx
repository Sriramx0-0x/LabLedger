"use client";
/** Teacher sets a student's C program mark by hand after reviewing their submits, or hands it back to the rubric. */
import { useRouter } from "next/navigation";
import { useId, useState, useTransition } from "react";
import { toast } from "sonner";
import { adjustCodeMark } from "@/app/actions/teacher";
import { Button } from "@/components/ui/button";

const field =
  "block w-full rounded-md border border-rule-strong bg-paper-light px-3 py-2 text-[0.9375rem] outline-none focus-visible:outline-2 focus-visible:outline-pen";

export function CodeMarkAdjust({
  sessionId,
  studentId,
  maxMark,
  current,
  teacherSet,
  locked,
}: {
  sessionId: string;
  studentId: string;
  maxMark: number;
  current: number | null;
  teacherSet: boolean;
  locked: boolean;
}) {
  const id = useId();
  const router = useRouter();
  const [mark, setMark] = useState(current != null ? String(current) : "");
  const [reason, setReason] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [pending, start] = useTransition();

  const send = (value: string) => {
    setError(null);
    start(async () => {
      const r = await adjustCodeMark({ sessionId, studentId, mark: value, reason });
      if (r.ok) {
        toast.success(value === "" ? "Mark handed back to the rubric." : "Mark saved.");
        setReason("");
        router.refresh();
      } else setError(r.error);
    });
  };

  if (locked) return <p className="text-ink-2">This lab's marks are locked, so the mark can't change.</p>;

  return (
    <form
      className="space-y-3"
      onSubmit={(e) => {
        e.preventDefault();
        send(mark.trim());
      }}
    >
      <div className="flex flex-wrap items-end gap-3">
        <label htmlFor={`${id}-mark`} className="block text-sm font-semibold">
          Mark out of {maxMark}
          <input
            id={`${id}-mark`}
            value={mark}
            onChange={(e) => setMark(e.target.value)}
            inputMode="decimal"
            pattern="[0-9]+(\.[0-9])?"
            required
            className={`${field} mt-1 w-28 text-center tabular-nums`}
          />
        </label>
        <label htmlFor={`${id}-reason`} className="block min-w-60 flex-1 text-sm font-semibold">
          Reason (kept in the audit log, required)
          <input
            id={`${id}-reason`}
            value={reason}
            onChange={(e) => setReason(e.target.value)}
            maxLength={200}
            required
            minLength={3}
            placeholder="e.g. logic right, printed the label twice"
            className={`${field} mt-1`}
          />
        </label>
      </div>
      <div className="flex flex-wrap gap-3">
        <Button type="submit" disabled={pending}>
          {pending ? "Saving…" : "Set this mark"}
        </Button>
        {teacherSet && (
          <Button type="button" variant="outline" disabled={pending || reason.trim().length < 3} onClick={() => send("")}>
            Go back to the automatic mark
          </Button>
        )}
      </div>
      {error && (
        <p role="alert" className="text-sm font-semibold text-redpen">
          {error}
        </p>
      )}
    </form>
  );
}

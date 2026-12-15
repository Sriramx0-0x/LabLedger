"use client";
import { UploadSimple } from "@phosphor-icons/react";
import { useRef, useState, useTransition } from "react";
import { toast } from "sonner";
import { importProblems } from "@/app/actions/problems";
import { Button } from "@/components/ui/button";

/** Pick a .json file of problems; it's read in the browser and checked again on the server. */
export function ProblemImport({ subjectId }: { subjectId: string }) {
  const input = useRef<HTMLInputElement>(null);
  const [error, setError] = useState<string | null>(null);
  const [pending, start] = useTransition();

  const onFile = (f: File | undefined) => {
    if (!f) return;
    setError(null);
    if (f.size > 1024 * 1024) {
      setError("That file is over 1 MB.");
      return;
    }
    start(async () => {
      const r = await importProblems(subjectId, await f.text());
      if (r.ok) toast.success(r.message);
      else setError(r.error);
      if (input.current) input.current.value = "";
    });
  };

  return (
    <div>
      <input
        ref={input}
        type="file"
        accept=".json,application/json"
        className="sr-only"
        id="ll-problem-file"
        onChange={(e) => onFile(e.target.files?.[0])}
      />
      <Button variant="outline" size="lg" disabled={pending} onClick={() => input.current?.click()}>
        <UploadSimple weight="bold" aria-hidden /> {pending ? "Importing…" : "Import from a file"}
      </Button>
      {error && (
        <p role="alert" className="mt-2 max-w-md text-sm font-semibold text-redpen">
          {error}
        </p>
      )}
    </div>
  );
}

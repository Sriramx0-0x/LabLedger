import Link from "next/link";
import { buttonVariants } from "@/components/ui/button";

export default function NotFound() {
  return (
    <main className="relative mx-auto flex min-h-dvh max-w-md flex-col items-center justify-center px-5 text-center">
      <p className="font-hand text-3xl text-redpen -rotate-2">torn page</p>
      <h1 className="font-display text-5xl font-semibold">This page isn&apos;t in the ledger</h1>
      <p className="mt-3 text-ink-2">It may have moved, or you don&apos;t have access to it.</p>
      <Link href="/" className={`${buttonVariants({ size: "lg" })} mt-8`}>
        Back to the start
      </Link>
    </main>
  );
}

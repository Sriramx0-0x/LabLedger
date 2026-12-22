import Link from "next/link";
import { buttonVariants } from "@/components/ui/button";

export default function NotFound() {
  return (
    <main className="relative mx-auto flex min-h-dvh max-w-md flex-col items-center justify-center px-5 text-center">
      <h1 className="gilt text-4xl leading-tight font-bold">Page not found</h1>
      <p className="mt-3 text-ink-2">The link may be old, or the page belongs to another account.</p>
      <Link href="/" className={`${buttonVariants({ size: "lg" })} mt-8`}>
        Go to the start page
      </Link>
    </main>
  );
}

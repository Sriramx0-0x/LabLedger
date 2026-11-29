import type { Metadata } from "next";
import { redirect } from "next/navigation";
import { LoginFlow } from "@/components/auth/login-flow";
import { getSession } from "@/lib/session";

export const metadata: Metadata = { title: "Sign in" };

export default async function LoginPage({ searchParams }: { searchParams: Promise<{ next?: string; as?: string }> }) {
  const { next, as } = await searchParams;
  const session = await getSession();
  if (session) redirect(session.role === "STUDENT" ? "/student" : "/teacher");
  const initial = as === "student" ? "STUDENT" : as === "teacher" ? "TEACHER" : next?.startsWith("/scan") ? "STUDENT" : null;

  return (
    <main className="relative mx-auto flex min-h-dvh w-full max-w-5xl flex-col items-center justify-center px-4 py-24">
      <LoginFlow next={next} initialRole={initial} scanning={Boolean(next?.startsWith("/scan"))} />
    </main>
  );
}

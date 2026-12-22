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
    <main className="desk relative flex min-h-dvh w-full flex-col items-center justify-center overflow-hidden px-4 py-10">
      <LoginFlow next={next} initialRole={initial} scanning={Boolean(next?.startsWith("/scan"))} />
    </main>
  );
}

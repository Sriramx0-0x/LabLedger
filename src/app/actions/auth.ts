"use server";
import bcrypt from "bcryptjs";
import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { z } from "zod";
import { db } from "@/lib/db";
import { check, clear, hit, RULES, waitText } from "@/lib/rate-limit";
import { clientIp } from "@/lib/request";
import { safeLocalPath } from "@/lib/safe-redirect";
import { createSession, destroySession } from "@/lib/session";
import { formFields } from "@/lib/validation";

const LoginSchema = z.object({
  role: z.enum(["TEACHER", "STUDENT"]),
  loginId: z.string().trim().min(3, "Enter your ID").max(100, "That ID is too long"),
  // bcrypt only looks at the first 72 bytes; a cap also stops megabyte "passwords" wasting CPU
  password: z.string().min(1, "Enter your password").max(128, "That password is too long"),
  next: z.string().max(512).optional(),
});

export type LoginState = { error?: string; field?: "loginId" | "password" } | undefined;

export async function login(_prev: LoginState, formData: FormData): Promise<LoginState> {
  const parsed = LoginSchema.safeParse(formFields(formData, ["role", "loginId", "password", "next"]));
  if (!parsed.success) {
    const issue = parsed.error.issues[0];
    return { error: issue?.message ?? "Check your details", field: issue?.path[0] as "loginId" | "password" };
  }
  const { role, password, next } = parsed.data;
  const loginId = role === "STUDENT" ? parsed.data.loginId.toUpperCase() : parsed.data.loginId.toLowerCase();

  // Rate limits, checked BEFORE bcrypt (which is slow on purpose).
  // Per IP: every attempt counts. Per account: only failures count, from any IP.
  // The account key is used whether or not the account exists, so the limit
  // itself never reveals which IDs are real.
  const ipKey = `login-ip:${(await clientIp()) ?? "unknown"}`;
  const accountKey = `login-account:${loginId}`;
  const byIp = hit(ipKey, RULES.loginIp);
  const byAccount = check(accountKey, RULES.loginAccount);
  if (!byIp.ok || !byAccount.ok) {
    const wait = !byIp.ok ? byIp.retryAfterSec : byAccount.ok ? 0 : byAccount.retryAfterSec;
    return { error: `Too many sign-in attempts. Try again in ${waitText(wait)}.` };
  }

  const user = await db.user.findUnique({ where: { loginId } });
  // Same message for unknown user and wrong password (no account enumeration).
  const ok = user && (await bcrypt.compare(password, user.passwordHash));
  if (!user || !ok) {
    hit(accountKey, RULES.loginAccount);
    return { error: "That ID and password don't match." };
  }
  clear(accountKey);
  if (user.role !== role && user.role !== "ADMIN") {
    return {
      error: role === "TEACHER" ? "This is a student account. Switch to “Student”." : "This is a teacher account. Switch to “Teacher”.",
    };
  }

  await createSession({ userId: user.id, role: user.role, name: user.name }, user.sessionVersion);
  // Re-render from the root so this person's theme and backdrop apply at once (the root
  // layout otherwise survives client navigation with the previous person's look).
  revalidatePath("/", "layout");
  redirect(safeLocalPath(next, user.role === "STUDENT" ? "/student" : "/teacher"));
}

export async function logout() {
  await destroySession();
  revalidatePath("/", "layout"); // a shared lab PC must not keep the last student's look
  redirect("/login");
}

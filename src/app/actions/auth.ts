"use server";
import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { z } from "zod";
import { audit } from "@/lib/audit";
import { db, setActor } from "@/lib/db";
import { hashPassword, passwordMatches, passwordProblem } from "@/lib/password";
import { clear, hit, RULES, waitText } from "@/lib/rate-limit";
import { clientIp } from "@/lib/request";
import { safeLocalPath } from "@/lib/safe-redirect";
import { createSession, destroySession, getPasswordSession, knownDevice } from "@/lib/session";
import { formFields } from "@/lib/validation";

const LoginSchema = z.object({
  role: z.enum(["TEACHER", "STUDENT"]),
  loginId: z.string().trim().min(3, "Enter your ID").max(100, "That ID is too long"),
  // bcrypt only looks at the first 72 bytes; a cap also stops megabyte "passwords" wasting CPU
  password: z.string().min(1, "Enter your password").max(128, "That password is too long"),
  next: z.string().max(512).optional(),
});

const HOME = { STUDENT: "/student", TEACHER: "/teacher", ADMIN: "/teacher" } as const;

export type LoginState = { error?: string; field?: "loginId" | "password" } | undefined;

export async function login(_prev: LoginState, formData: FormData): Promise<LoginState> {
  const parsed = LoginSchema.safeParse(formFields(formData, ["role", "loginId", "password", "next"]));
  if (!parsed.success) {
    const issue = parsed.error.issues[0];
    return { error: issue?.message ?? "Check your details", field: issue?.path[0] as "loginId" | "password" };
  }
  const { role, password, next } = parsed.data;
  const loginId = role === "STUDENT" ? parsed.data.loginId.toUpperCase() : parsed.data.loginId.toLowerCase();

  // Rate limits, counted BEFORE the slow password check, so many guesses sent at the same moment
  // can't all slip in before the first one is counted. Per IP: every attempt. Per account: cleared
  // by a success. The account key is used whether or not the account exists, so the limit itself
  // never reveals which IDs are real.
  const user = await db.user.findUnique({ where: { loginId }, omit: { passwordHash: false } });
  const device = user && (await knownDevice(user.id));
  const accountKey = device ? `login-device:${device}` : `login-account:${loginId}`;
  const byIp = hit(`login-ip:${(await clientIp()) ?? "unknown"}`, RULES.loginIp);
  const byAccount = hit(accountKey, RULES.loginAccount);
  const refused = !byIp.ok ? byIp : !byAccount.ok ? byAccount : null;
  if (refused) return { error: `Too many sign-in attempts. Try again in ${waitText(refused.retryAfterSec)}.` };

  // Same work and same message for an unknown ID and a wrong password (no account enumeration).
  const ok = await passwordMatches(password, user?.passwordHash);
  const who = user?.id ?? "unknown"; // never what was typed: people type passwords into the wrong box
  await audit({ actorUserId: who, action: ok ? "LOGIN_OK" : "LOGIN_FAIL", targetType: "User", targetId: who });
  if (!user || !ok) return { error: "That ID and password don't match." };
  clear(accountKey);
  if (user.role !== role && user.role !== "ADMIN") {
    return {
      error: role === "TEACHER" ? "This is a student account. Switch to “Student”." : "This is a teacher account. Switch to “Teacher”.",
    };
  }

  await createSession(user.id, user.sessionVersion);
  // Re-render from the root so this person's theme and backdrop apply at once (the root
  // layout otherwise survives client navigation with the previous person's look).
  revalidatePath("/", "layout");
  if (user.mustChangePassword) redirect(`/password${next ? `?next=${encodeURIComponent(next)}` : ""}`);
  redirect(safeLocalPath(next, HOME[user.role]));
}

export type PasswordState = { ok?: true; error?: string; field?: "current" | "password" | "confirm" } | undefined;

const ChangePassword = z.object({
  current: z.string().min(1, "Enter your current password").max(128),
  password: z.string().max(256),
  confirm: z.string().max(256),
  next: z.string().max(512).optional(),
});

/**
 * Change your own password. Asks for the current one, so an unlocked laptop isn't enough. The
 * database signs out every other device and logs the change (prisma/sql/audit.sql).
 */
export async function changePassword(_prev: PasswordState, formData: FormData): Promise<PasswordState> {
  const me = await getPasswordSession();
  if (!me) redirect("/login");
  const parsed = ChangePassword.safeParse(formFields(formData, ["current", "password", "confirm", "next"]));
  if (!parsed.success) {
    const issue = parsed.error.issues[0];
    return { error: issue?.message ?? "Fill in all three boxes", field: issue?.path[0] as "current" };
  }
  const { current, password, confirm, next } = parsed.data;

  const key = `password:${me.userId}`;
  const rl = hit(key, RULES.loginAccount);
  if (!rl.ok) return { error: `Too many tries. Try again in ${waitText(rl.retryAfterSec)}.` };
  const user = await db.user.findUniqueOrThrow({ where: { id: me.userId }, omit: { passwordHash: false } });
  if (!(await passwordMatches(current, user.passwordHash))) return { error: "That isn't your current password.", field: "current" };
  const problem = password === current ? "Choose a password you aren't using now." : passwordProblem(password, user);
  if (problem) return { error: problem, field: "password" };
  if (password !== confirm) return { error: "The two new passwords don't match.", field: "confirm" };

  const passwordHash = await hashPassword(password);
  const { sessionVersion } = await db.$transaction(async (tx) => {
    await setActor(tx, me.userId);
    return tx.user.update({ where: { id: me.userId }, data: { passwordHash, mustChangePassword: false } });
  });
  clear(key);
  await createSession(me.userId, sessionVersion); // this device stays signed in
  if (me.mustChangePassword) redirect(safeLocalPath(next, HOME[me.role]));
  return { ok: true };
}

export async function logout() {
  await destroySession();
  revalidatePath("/", "layout"); // a shared lab PC must not keep the last student's look
  redirect("/login");
}

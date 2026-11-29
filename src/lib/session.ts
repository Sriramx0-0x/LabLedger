import "server-only";
import type { Role } from "@prisma/client";
/**
 * Local session layer: a signed, httpOnly JWT cookie.
 * Deliberately small so it can be swapped for Neon Auth (Better Auth) later.
 * Only getSession/createSession/destroySession are used by the app.
 */
import { jwtVerify, SignJWT } from "jose";
import { cookies } from "next/headers";
import { redirect } from "next/navigation";
import { cache } from "react";
import { db } from "./db";

const COOKIE = "ll_session";
const MAX_AGE = 60 * 60 * 12; // 12h: one college day

export type Session = { userId: string; role: Role; name: string };

function key() {
  const secret = process.env.SESSION_SECRET;
  if (!secret || secret.length < 32) throw new Error("SESSION_SECRET is missing or too short");
  return new TextEncoder().encode(secret);
}

export async function createSession(s: Session) {
  const token = await new SignJWT(s).setProtectedHeader({ alg: "HS256" }).setIssuedAt().setExpirationTime(`${MAX_AGE}s`).sign(key());
  (await cookies()).set(COOKIE, token, {
    httpOnly: true,
    sameSite: "lax",
    secure: process.env.NODE_ENV === "production",
    path: "/",
    maxAge: MAX_AGE,
  });
}

export async function destroySession() {
  (await cookies()).delete(COOKIE);
}

/**
 * The signed-in user, or null. A valid cookie for a user that no longer exists
 * (e.g. after the demo data was reset) counts as signed out, so the person
 * lands on the login page instead of a dead end. Cached per request.
 */
export const getSession = cache(async (): Promise<Session | null> => {
  const token = (await cookies()).get(COOKIE)?.value;
  if (!token) return null;
  let s: Session;
  try {
    const { payload } = await jwtVerify(token, key());
    s = { userId: String(payload.userId), role: payload.role as Role, name: String(payload.name) };
  } catch {
    return null;
  }
  const user = await db.user.findUnique({ where: { id: s.userId }, select: { role: true, name: true } });
  if (!user) return null;
  return { userId: s.userId, role: user.role, name: user.name };
});

export async function requireRole(role: Role | Role[], next?: string): Promise<Session> {
  const s = await getSession();
  const allowed = Array.isArray(role) ? role : [role];
  if (!s) redirect(next ? `/login?next=${encodeURIComponent(next)}` : "/login");
  // Signed in, but this page belongs to the other role: go home, never back to /login (that would loop).
  if (!(allowed.includes(s.role) || s.role === "ADMIN")) redirect(s.role === "STUDENT" ? "/student" : "/teacher");
  return s;
}

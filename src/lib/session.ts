import "server-only";
/**
 * Local session layer: a signed, httpOnly JWT cookie.
 * Deliberately small so it can be swapped for Neon Auth (Better Auth) later.
 */
import { randomUUID } from "node:crypto";
import type { Role } from "@prisma/client";
import { type JWTPayload, jwtVerify, SignJWT } from "jose";
import { cookies } from "next/headers";
import { redirect } from "next/navigation";
import { cache } from "react";
import { db } from "./db";

// "__Host-": the browser accepts the cookie only over HTTPS and only from this exact host, so another
// site under the same college domain can't plant one of its own.
const COOKIE = "__Host-ll_session";
const DEVICE_COOKIE = "__Host-ll_device";
const COOKIE_OPTIONS = { httpOnly: true, sameSite: "lax", secure: true, path: "/" } as const;
const MAX_AGE = 60 * 60 * 12; // 12h: one college day
const DEVICE_MAX_AGE = 60 * 60 * 24 * 180;

export type Session = { userId: string; role: Role; name: string };

function key() {
  const secret = process.env.SESSION_SECRET;
  if (!secret || secret.length < 32) throw new Error("SESSION_SECRET is missing or too short");
  return new TextEncoder().encode(secret);
}

/** Set a signed cookie. The audience says what it's for, so one kind can never be used as the other. */
async function setSigned(name: string, audience: string, payload: JWTPayload, maxAge: number) {
  const token = await new SignJWT(payload)
    .setProtectedHeader({ alg: "HS256" })
    .setAudience(audience)
    .setIssuedAt()
    .setExpirationTime(`${maxAge}s`)
    .sign(key());
  (await cookies()).set(name, token, { ...COOKIE_OPTIONS, maxAge });
}

async function readSigned(name: string, audience: string): Promise<JWTPayload | null> {
  const token = (await cookies()).get(name)?.value;
  if (!token) return null;
  return jwtVerify(token, key(), { audience }).then(
    (r) => r.payload,
    () => null, // expired, altered, or signed for something else
  );
}

/** Sign in: the cookie records the user's current sessionVersion (see revokeSessions). */
export async function createSession(userId: string, version: number) {
  await setSigned(COOKIE, "session", { userId, v: version }, MAX_AGE);
  await setSigned(DEVICE_COOKIE, "device", { userId, id: randomUUID() }, DEVICE_MAX_AGE);
}

/**
 * Has this browser signed in to this account before? Returns its id, or null. Wrong guesses from a
 * known browser are counted on their own, so a stranger who guesses until the account is locked
 * doesn't lock its owner out. It lets nobody in: the password is still checked.
 */
export async function knownDevice(userId: string): Promise<string | null> {
  const p = await readSigned(DEVICE_COOKIE, "device");
  return p?.userId === userId ? String(p.id) : null;
}

/**
 * Invalidate every session this user has, on every device: bump the version, and
 * any cookie carrying the old number is refused from the next request on.
 * A cookie is a copy the browser holds; deleting OUR copy doesn't kill a stolen one.
 */
export async function revokeSessions(userId: string) {
  await db.user.update({ where: { id: userId }, data: { sessionVersion: { increment: 1 } } });
}

/** Sign out: revoke server-side first (kills stolen copies too), then drop this browser's cookie. */
export async function destroySession() {
  const s = await getPasswordSession();
  if (s) await revokeSessions(s.userId);
  (await cookies()).delete({ ...COOKIE_OPTIONS, name: COOKIE });
}

/**
 * The signed-in user, including one who still has to replace the password they were given. Only
 * sign-out and the password screen may use this; everything else uses getSession(). Cached per request.
 *
 * A valid cookie for a user that no longer exists (e.g. after the demo data was reset) counts as
 * signed out, so the person lands on the login page instead of a dead end.
 */
export const getPasswordSession = cache(async (): Promise<(Session & { mustChangePassword: boolean }) | null> => {
  const p = await readSigned(COOKIE, "session");
  if (!p) return null;
  const userId = String(p.userId);
  const user = await db.user.findUnique({
    where: { id: userId },
    select: { role: true, name: true, sessionVersion: true, mustChangePassword: true },
  });
  // Revoked? (signed out somewhere, or password changed)
  if (!user || p.v !== user.sessionVersion) return null;
  return { userId, role: user.role, name: user.name, mustChangePassword: user.mustChangePassword };
});

/** The signed-in user, or null. Someone who hasn't chosen their own password yet counts as signed out. */
export async function getSession(): Promise<Session | null> {
  const s = await getPasswordSession();
  return s && !s.mustChangePassword ? { userId: s.userId, role: s.role, name: s.name } : null;
}

export async function requireRole(role: Role | Role[], next?: string): Promise<Session> {
  const s = await getSession();
  const allowed = Array.isArray(role) ? role : [role];
  if (!s) redirect(`${(await getPasswordSession()) ? "/password" : "/login"}${next ? `?next=${encodeURIComponent(next)}` : ""}`);
  // Signed in, but this page belongs to the other role: go home, never back to /login (that would loop).
  if (!(allowed.includes(s.role) || s.role === "ADMIN")) redirect(s.role === "STUDENT" ? "/student" : "/teacher");
  return s;
}

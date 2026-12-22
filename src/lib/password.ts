import "server-only";
import bcrypt from "bcryptjs";

/** bcrypt reads only the first 72 bytes: anything longer would be cut off without a word. */
const MAX_BYTES = 72;
const MIN_LENGTH = 10;
const COST = 10; // about 60 ms here. A whole class signs in at once, so a higher cost would queue them.

export const hashPassword = (password: string) => bcrypt.hash(password, COST);

/** A hash no password matches. Checking against it makes an unknown ID take as long as a real one. */
const NOBODY = bcrypt.hashSync(crypto.randomUUID(), COST);
export const passwordMatches = (password: string, hash = NOBODY) => bcrypt.compare(password, hash);

/**
 * What's wrong with a new password, in plain words, or null if it's fine. Length matters most, so
 * there is no "one capital, one symbol" rule (NIST SP 800-63B); what's refused is what a classmate
 * would try first.
 */
export function passwordProblem(password: string, who: { loginId: string; name: string }): string | null {
  if (password.length < MIN_LENGTH) return `Use at least ${MIN_LENGTH} characters. Three or four random words work well.`;
  if (Buffer.byteLength(password) > MAX_BYTES) return "That's too long. Keep it under 72 characters.";
  const lower = password.toLowerCase();
  const guessable = [who.loginId.split("@")[0] ?? "", ...who.name.split(/\s+/), "password", "labledger"];
  if (guessable.some((g) => g.length > 2 && lower.includes(g.toLowerCase())))
    return "Leave out your name, your ID and the word “password”. Those are the first things people try.";
  if (/^\d+$/.test(password) || new Set(lower).size < 5) return "That's too easy to guess. Mix in more different letters.";
  return null;
}

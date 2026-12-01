/**
 * Only ever redirect inside our own site.
 *
 * A path like "/teacher" is safe. These are NOT, even though they start with "/":
 *   "//evil.com"   → browsers read it as "https://evil.com" (protocol-relative URL)
 *   "/\evil.com"   → some browsers treat "\" like "/", so this is "//evil.com" too
 * Letting user input pick the redirect target is an "open redirect": phishing links
 * can start on our trusted domain and land on a fake login page.
 */
export function safeLocalPath(target: unknown, fallback: string): string {
  if (typeof target !== "string") return fallback;
  if (!target.startsWith("/")) return fallback;
  if (target.startsWith("//") || target.startsWith("/\\")) return fallback;
  // control characters (tabs, newlines) are stripped by browsers and can smuggle "//" back in
  for (let i = 0; i < target.length; i++) if (target.charCodeAt(i) < 0x20) return fallback;
  return target;
}

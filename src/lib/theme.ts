import type { ThemePref } from "./appearance";

/**
 * Light/dark switching.
 *
 * <html data-theme-pref="SYSTEM|LIGHT|DARK"> is what the person chose (set by the server).
 * <html data-theme="light|dark"> is what is shown; tokens.css keys off this one.
 *
 * "System" can only be resolved in the browser (it's the OS setting), so
 * themeScript runs in <head> before the first paint: no flash of the wrong theme.
 */
export type ResolvedTheme = "light" | "dark";

const DARK_QUERY = "(prefers-color-scheme: dark)";

export function resolveTheme(pref: ThemePref): ResolvedTheme {
  if (pref === "LIGHT") return "light";
  if (pref === "DARK") return "dark";
  return window.matchMedia(DARK_QUERY).matches ? "dark" : "light";
}

export function applyTheme(pref: ThemePref): ResolvedTheme {
  const resolved = resolveTheme(pref);
  const html = document.documentElement;
  html.dataset.themePref = pref;
  html.dataset.theme = resolved;
  return resolved;
}

export function onSystemThemeChange(fn: () => void) {
  const mq = window.matchMedia(DARK_QUERY);
  mq.addEventListener("change", fn);
  return () => mq.removeEventListener("change", fn);
}

/** Inline, pre-paint. Static text (no user data), allowed by the page's CSP nonce. */
export const themeScript = `(function(){try{var h=document.documentElement,p=h.dataset.themePref;h.dataset.theme=p==="DARK"?"dark":p==="LIGHT"?"light":(matchMedia("${DARK_QUERY}").matches?"dark":"light")}catch(e){}})()`;

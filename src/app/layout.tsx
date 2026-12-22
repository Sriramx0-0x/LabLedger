import type { Metadata, Viewport } from "next";
import { headers } from "next/headers";
import { Toaster } from "sonner";
import { MotionRoot } from "@/components/motion/motion-root";
import { SmoothScroll } from "@/components/motion/smooth-scroll";
import { AppLoader, loaderSeenScript } from "@/components/shell/app-loader";
import { AppearanceProvider } from "@/components/shell/appearance-provider";
import { Backdrop } from "@/components/shell/backdrop/backdrop";
import { Clock } from "@/components/shell/clock";
import { NavLoader } from "@/components/shell/nav-loader";
import { BackdropPauseButton } from "@/components/shell/personalize";
import { htmlAttrs } from "@/lib/appearance";
import { getAppearance } from "@/lib/appearance-server";
import { fontVariables } from "@/lib/fonts";
import { themeScript } from "@/lib/theme";
import "lenis/dist/lenis.css";
import "./globals.css";

export const metadata: Metadata = {
  title: { default: "LabLedger", template: "%s | LabLedger" },
  description:
    "Lab attendance and marks, entered once. Students scan in, photograph their sheets, and the marks land in the teacher's ledger.",
};

export const viewport: Viewport = {
  themeColor: [
    { media: "(prefers-color-scheme: light)", color: "#f5f6f8" },
    { media: "(prefers-color-scheme: dark)", color: "#121419" },
  ],
  width: "device-width",
  initialScale: 1,
};

export default async function RootLayout({ children }: Readonly<{ children: React.ReactNode }>) {
  // The CSP nonce for this request (src/middleware.ts). Reading headers also makes every
  // page render per request, which a nonce needs (a cached page would carry a stale one).
  const nonce = (await headers()).get("x-nonce") ?? undefined;
  const appearance = await getAppearance();
  return (
    <html lang="en" className={fontVariables} {...htmlAttrs(appearance)} suppressHydrationWarning>
      <head>
        {/* suppressHydrationWarning: browsers hide a script's nonce from the DOM after load (so page
            scripts can't steal it), so React sees nonce="" vs the server's value. Expected, not a bug. */}
        {/* biome-ignore lint/security/noDangerouslySetInnerHtml: static, first-party pre-paint flag */}
        <script nonce={nonce} suppressHydrationWarning dangerouslySetInnerHTML={{ __html: loaderSeenScript }} />
        {/* Resolve "System" theme before the first paint, so there is no light flash in dark mode. */}
        {/* biome-ignore lint/security/noDangerouslySetInnerHtml: static, first-party pre-paint theme */}
        <script nonce={nonce} suppressHydrationWarning dangerouslySetInnerHTML={{ __html: themeScript }} />
      </head>
      <body>
        <AppearanceProvider initial={appearance}>
          <AppLoader />
          <NavLoader />
          <Backdrop />
          <BackdropPauseButton />
          <Clock />
          <SmoothScroll />
          <MotionRoot>{children}</MotionRoot>
          <Toaster
            position="bottom-center"
            toastOptions={{
              classNames: {
                toast: "!bg-paper-light !border !border-ink/10 !text-ink !rounded-xl !shadow-card-hover !font-sans",
              },
            }}
          />
        </AppearanceProvider>
      </body>
    </html>
  );
}

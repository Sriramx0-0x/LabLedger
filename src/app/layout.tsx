import type { Metadata, Viewport } from "next";
import { Caveat, Geist, Geist_Mono } from "next/font/google";
import { headers } from "next/headers";
import { Toaster } from "sonner";
import { PageTurn } from "@/components/motion/page-turn";
import { SmoothScroll } from "@/components/motion/smooth-scroll";
import { AppLoader, loaderSeenScript } from "@/components/shell/app-loader";
import { Clock } from "@/components/shell/clock";
import { DoodleBackground } from "@/components/shell/doodle-background";
import "lenis/dist/lenis.css";
import "./globals.css";

const geist = Geist({ subsets: ["latin"], variable: "--font-geist", display: "swap" });
const geistMono = Geist_Mono({ subsets: ["latin"], variable: "--font-geist-mono", display: "swap" });
// Handwriting only inside drawn illustrations (book loader, desk calendar), never in the UI.
const caveat = Caveat({ subsets: ["latin"], variable: "--font-caveat", display: "swap" });

export const metadata: Metadata = {
  title: { default: "LabLedger", template: "%s · LabLedger" },
  description:
    "Lab attendance and marks, entered once. Students scan in, photograph their sheets, and the marks land in the teacher's ledger.",
};

export const viewport: Viewport = {
  themeColor: "#f4f0e8",
  width: "device-width",
  initialScale: 1,
};

export default async function RootLayout({ children }: Readonly<{ children: React.ReactNode }>) {
  // The CSP nonce for this request (src/middleware.ts). Reading headers also makes every
  // page render per request, which a nonce needs (a cached page would carry a stale one).
  const nonce = (await headers()).get("x-nonce") ?? undefined;
  return (
    <html lang="en" className={`${geist.variable} ${geistMono.variable} ${caveat.variable}`} suppressHydrationWarning>
      <head>
        {/* suppressHydrationWarning: browsers hide a script's nonce from the DOM after load (so page
            scripts can't steal it), so React sees nonce="" vs the server's value. Expected, not a bug. */}
        {/* biome-ignore lint/security/noDangerouslySetInnerHtml: static, first-party pre-paint flag */}
        <script nonce={nonce} suppressHydrationWarning dangerouslySetInnerHTML={{ __html: loaderSeenScript }} />
        {["near", "mid", "far"].map((n) => (
          <link key={n} rel="preload" as="image" type="image/svg+xml" href={`/doodles/${n}.svg`} />
        ))}
      </head>
      <body className="grain">
        <AppLoader />
        <DoodleBackground />
        <Clock />
        <SmoothScroll />
        <PageTurn>{children}</PageTurn>
        <Toaster
          position="bottom-center"
          toastOptions={{
            classNames: {
              toast: "!bg-paper-light !border !border-ink/10 !text-ink !rounded-xl !shadow-card-hover !font-sans",
            },
          }}
        />
      </body>
    </html>
  );
}

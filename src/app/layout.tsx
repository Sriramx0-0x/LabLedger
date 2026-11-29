import type { Metadata, Viewport } from "next";
import { Bricolage_Grotesque, Caveat, Fraunces, JetBrains_Mono } from "next/font/google";
import { Toaster } from "sonner";
import { PageTurn } from "@/components/motion/page-turn";
import { SmoothScroll } from "@/components/motion/smooth-scroll";
import { AppLoader, loaderSeenScript } from "@/components/shell/app-loader";
import { Clock } from "@/components/shell/clock";
import { DoodleBackground } from "@/components/shell/doodle-background";
import "lenis/dist/lenis.css";
import "./globals.css";

const fraunces = Fraunces({ subsets: ["latin"], variable: "--font-fraunces", axes: ["SOFT", "WONK", "opsz"], display: "swap" });
const bricolage = Bricolage_Grotesque({ subsets: ["latin"], variable: "--font-bricolage", display: "swap" });
const caveat = Caveat({ subsets: ["latin"], variable: "--font-caveat", display: "swap" });
const jetbrains = JetBrains_Mono({ subsets: ["latin"], variable: "--font-jetbrains", display: "swap" });

export const metadata: Metadata = {
  title: { default: "LabLedger", template: "%s · LabLedger" },
  description:
    "Lab attendance and marks, entered once. Students scan in, photograph their sheets, and the marks land in the teacher's ledger.",
};

export const viewport: Viewport = {
  themeColor: "#f2e9d6",
  width: "device-width",
  initialScale: 1,
};

export default function RootLayout({ children }: Readonly<{ children: React.ReactNode }>) {
  return (
    <html
      lang="en"
      className={`${fraunces.variable} ${bricolage.variable} ${caveat.variable} ${jetbrains.variable}`}
      suppressHydrationWarning
    >
      <head>
        {/* biome-ignore lint/security/noDangerouslySetInnerHtml: static, first-party pre-paint flag */}
        <script dangerouslySetInnerHTML={{ __html: loaderSeenScript }} />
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
              toast: "!bg-paper-light !border-2 !border-ink !text-ink !rounded-xl !shadow-[3px_3px_0_var(--ink)] !font-sans",
            },
          }}
        />
      </body>
    </html>
  );
}

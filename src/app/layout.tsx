import type { Metadata } from "next";
import { Geist, Geist_Mono } from "next/font/google";
import Link from "next/link";
import { HoldamLogo } from "@/components/Logo";
import "./globals.css";

const geistSans = Geist({
  variable: "--font-geist-sans",
  subsets: ["latin"],
});

const geistMono = Geist_Mono({
  variable: "--font-geist-mono",
  subsets: ["latin"],
});

export const metadata: Metadata = {
  metadataBase: new URL("https://holdam-zeta.vercel.app"),
  title: "Holdam. Booking deposits neither side can run away with",
  description:
    "Holdam locks a booking deposit on Stellar until the agreed rules open. Customer can reclaim early, business claims after service with a completion code.",
  icons: {
    icon: [
      { url: "/favicon.ico", sizes: "any" },
      { url: "/icon.svg", type: "image/svg+xml" },
    ],
    apple: "/apple-icon",
  },
  openGraph: {
    title: "Holdam. Booking deposits neither side can run away with",
    description:
      "Agree the terms. Lock the deposit. The agreed rules decide when the money is released or returned.",
    type: "website",
  },
  twitter: {
    card: "summary_large_image",
    title: "Holdam. Booking deposits neither side can run away with",
    description:
      "Agree the terms. Lock the deposit. The agreed rules decide when the money is released or returned.",
  },
};

export default function RootLayout({ children }: LayoutProps<"/">) {
  return (
    <html
      lang="en"
      className={`${geistSans.variable} ${geistMono.variable} h-full antialiased`}
    >
      <body className="flex min-h-full flex-col bg-cream text-ink">
        <header className="bg-pine text-cream">
          <div className="mx-auto flex w-full max-w-7xl items-center justify-between px-5 py-4 sm:px-8">
            <Link href="/" aria-label="Holdam home" className="flex items-center">
              <HoldamLogo />
            </Link>
            <div className="flex items-center gap-3">
              <span className="hidden rounded-full border border-cream/30 px-3 py-1 text-xs font-bold sm:inline-block">
                Stellar testnet demo
              </span>
              <Link
                href="/#create"
                className="rounded-full bg-amber-bright px-4 py-2 text-sm font-bold text-pine-deep transition hover:bg-amber-soft"
              >
                Try a booking
              </Link>
            </div>
          </div>
        </header>
        <main className="flex-1">{children}</main>
        <footer className="bg-pine-deep text-cream/80">
          <div className="mx-auto flex w-full max-w-7xl flex-wrap items-center justify-between gap-3 px-5 py-8 text-sm sm:px-8">
            <div className="flex items-center gap-3 text-cream">
              <HoldamLogo markClassName="h-8 w-8" textClassName="text-lg" />
              <span className="font-bold">Neither side can run.</span>
            </div>
            <p>
              Stellar testnet only. Test XLM has no real value. Demo keys stay in your
              browser, never on a server.
            </p>
          </div>
        </footer>
      </body>
    </html>
  );
}

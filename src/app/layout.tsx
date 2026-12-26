import type { Metadata } from "next";
import { Geist, Geist_Mono } from "next/font/google";
import Link from "next/link";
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
  title: "Holdam. Booking deposits neither side can run away with",
  description:
    "Holdam locks a booking deposit on Stellar until the agreed rules open. Customer can reclaim early, business claims after service with a completion code.",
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
            <Link href="/" className="flex items-center gap-2.5">
              <span className="flex h-10 w-10 items-center justify-center rounded-xl bg-amber-bright text-xl font-black text-pine-deep">
                H
              </span>
              <span className="text-2xl font-black tracking-tight">Holdam</span>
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
            <p className="font-bold text-cream">Holdam. Neither side can run.</p>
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

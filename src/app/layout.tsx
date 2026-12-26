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
        <header className="mx-auto flex w-full max-w-6xl items-center justify-between px-5 py-5 sm:px-8">
          <Link href="/" className="flex items-center gap-2.5">
            <span className="flex h-9 w-9 items-center justify-center rounded-full bg-pine text-lg font-bold text-amber-soft">
              H
            </span>
            <span className="text-xl font-bold tracking-tight text-pine">Holdam</span>
          </Link>
          <span className="rounded-full border border-pine/20 bg-white/60 px-3 py-1 text-xs font-semibold text-pine">
            Stellar testnet demo
          </span>
        </header>
        <main className="flex-1">{children}</main>
        <footer className="mx-auto w-full max-w-6xl px-5 py-10 text-sm text-ink-soft sm:px-8">
          <p>
            Holdam runs on Stellar testnet. Deposits here are test XLM with no real value.
            Demo keys stay in your browser and are never sent to a server.
          </p>
        </footer>
      </body>
    </html>
  );
}

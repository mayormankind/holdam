"use client";

import { Suspense, useCallback, useEffect, useMemo, useState } from "react";
import Link from "next/link";
import { useSearchParams } from "next/navigation";
import * as StellarSdk from "@stellar/stellar-sdk";
import RulesTimeline from "@/components/RulesTimeline";
import {
  completionCodeMatches,
  decodeBooking,
  deriveStatus,
  encodeBooking,
  shortKey,
  type Booking,
} from "@/lib/booking";
import {
  claimableBalanceExists,
  claimDeposit,
  explorerAccountUrl,
  explorerTxUrl,
  friendlyError,
} from "@/lib/stellar";
import { loadBooking, loadCompletionCode, loadDemoKeys, saveBooking } from "@/lib/storage";

type Role = "customer" | "merchant";

function BookingView() {
  const searchParams = useSearchParams();
  const encoded = searchParams.get("d");

  const urlBooking = useMemo(() => (encoded ? decodeBooking(encoded) : null), [encoded]);
  const notFound = !urlBooking;
  const [booking, setBooking] = useState<Booking | null>(() => {
    if (!urlBooking || typeof window === "undefined") return urlBooking;
    return loadBooking(urlBooking.id) ?? urlBooking;
  });
  const [role, setRole] = useState<Role>("customer");
  const [nowSec, setNowSec] = useState(() => Math.floor(Date.now() / 1000));
  const [balanceExists, setBalanceExists] = useState<boolean | null>(null);
  const [codeInput, setCodeInput] = useState("");
  const [codeOk, setCodeOk] = useState(false);
  const [busy, setBusy] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [copied, setCopied] = useState(false);

  useEffect(() => {
    const timer = setInterval(() => setNowSec(Math.floor(Date.now() / 1000)), 1000);
    return () => clearInterval(timer);
  }, []);

  const refreshBalance = useCallback(async (balanceId: string) => {
    const exists = await claimableBalanceExists(balanceId);
    setBalanceExists(exists);
    return exists;
  }, []);

  useEffect(() => {
    if (!booking || booking.finalStatus) return;
    const balanceId = booking.balanceId;
    const firstCheck = setTimeout(() => void refreshBalance(balanceId), 0);
    const timer = setInterval(() => void refreshBalance(balanceId), 15000);
    return () => {
      clearTimeout(firstCheck);
      clearInterval(timer);
    };
  }, [booking, refreshBalance]);

  useEffect(() => {
    if (!booking) return;
    let cancelled = false;
    void completionCodeMatches(codeInput, booking.completionCodeHash).then((ok) => {
      if (!cancelled) setCodeOk(ok);
    });
    return () => {
      cancelled = true;
    };
  }, [booking, codeInput]);

  const status = useMemo(
    () => (booking ? deriveStatus(booking, nowSec, balanceExists) : null),
    [booking, nowSec, balanceExists],
  );

  const demoKeys = booking ? loadDemoKeys(booking.id) : null;
  const savedCode = booking ? loadCompletionCode(booking.id) : null;

  async function runClaim(kind: "claimed" | "reclaimed") {
    if (!booking || !demoKeys) return;
    setError(null);
    setBusy(kind === "claimed" ? "Business claiming deposit..." : "Customer reclaiming deposit...");
    try {
      const secret = kind === "claimed" ? demoKeys.merchantSecret : demoKeys.customerSecret;
      const claimant = StellarSdk.Keypair.fromSecret(secret);
      const result = await claimDeposit({
        claimant,
        balanceId: booking.balanceId,
        onPending: () => setBusy("Waiting for Stellar to confirm. Same transaction, safe to wait"),
      });
      const updated: Booking = { ...booking, finalStatus: kind, finalTxHash: result.txHash };
      saveBooking(updated);
      setBooking(updated);
      setBalanceExists(false);
    } catch (err) {
      setError(friendlyError(err));
      void refreshBalance(booking.balanceId);
    } finally {
      setBusy(null);
    }
  }

  async function copyLink() {
    if (!booking) return;
    const url = `${window.location.origin}/booking?d=${encodeBooking(booking)}`;
    await navigator.clipboard.writeText(url);
    setCopied(true);
    setTimeout(() => setCopied(false), 2000);
  }

  if (notFound) {
    return (
      <div className="mx-auto w-full max-w-3xl px-5 py-20 sm:px-8">
        <span className="stamp text-base text-stamp">No slip</span>
        <h1 className="mt-6 text-4xl font-black tracking-tight text-pine sm:text-5xl">
          No booking in this link
        </h1>
        <p className="mt-4 text-lg leading-relaxed text-ink-soft">
          This page needs a booking link created on the home page. The link carries the
          public booking rules, never any secret keys.
        </p>
        <Link
          href="/"
          className="mt-8 inline-block rounded-full bg-pine px-7 py-3.5 font-black text-amber-soft"
        >
          Create a booking deposit
        </Link>
      </div>
    );
  }

  if (!booking || !status) {
    return (
      <div className="mx-auto w-full max-w-3xl px-5 py-20 sm:px-8">
        <p className="font-semibold text-ink-soft">Loading booking...</p>
      </div>
    );
  }

  const settled = Boolean(booking.finalStatus) || balanceExists === false;
  const stampText = settled
    ? booking.finalStatus === "claimed"
      ? "Released"
      : "Reclaimed"
    : "Locked";
  const stampCls = settled ? "text-pine" : "text-stamp";

  return (
    <div className="w-full overflow-x-clip">
      {/* Booking hero */}
      <section className="relative bg-pine text-cream">
        <div className="dot-grid absolute inset-0" aria-hidden />
        <div
          className="absolute -right-24 -top-24 h-72 w-72 rounded-full border-[28px] border-amber-bright/20"
          aria-hidden
        />
        <div className="relative mx-auto w-full max-w-7xl px-5 pb-16 pt-10 sm:px-8 lg:pb-20 lg:pt-14">
          <div className="flex flex-wrap items-start justify-between gap-6">
            <div className="max-w-3xl">
              <p className="inline-block rounded-full bg-amber-bright px-4 py-1.5 text-sm font-black text-pine-deep">
                Booking deposit slip
              </p>
              <h1 className="mt-5 text-[clamp(2.2rem,6vw,4.2rem)] font-black leading-[1.02] tracking-tight">
                {booking.service}
              </h1>
              <p className="mt-4 text-lg text-cream/85">
                {booking.businessName} · booked by {booking.customerName}
              </p>
            </div>
            <div className="rounded-3xl bg-paper p-6 text-ink shadow-[0_24px_48px_rgba(0,0,0,0.3)]">
              <div className="flex items-start justify-between gap-6">
                <p className="font-mono text-xs font-bold tracking-[0.25em] text-ink-soft">
                  DEPOSIT HELD
                </p>
                <span className={`stamp text-sm ${stampCls}`}>{stampText}</span>
              </div>
              <p className="mt-3 text-5xl font-black tracking-tight text-pine">
                {booking.amountXlm} <span className="text-xl">test XLM</span>
              </p>
              <p className="mt-2 font-black text-amber-warm">{status.headline}</p>
            </div>
          </div>
          <p className="mt-10 flex max-w-3xl items-start gap-2.5 text-sm leading-relaxed text-cream/80">
            <span className="mt-1.5 h-2.5 w-2.5 shrink-0 rounded-full bg-amber-bright" aria-hidden />
            <span>
              <strong className="text-cream">Demo mode.</strong> Stellar testnet only, no
              real money. Refresh is safe, deadlines are fixed times, the countdown is only
              a display. A different browser shows rules and proof, actions stay disabled
              because demo keys live in the creating browser. Production uses each party
              wallet.
            </span>
          </p>
        </div>
      </section>

      <div className="mx-auto grid w-full max-w-7xl gap-6 px-5 py-12 sm:px-8 lg:grid-cols-[1fr_400px] lg:py-16">
        <div className="space-y-6">
          <section className="rounded-[2rem] bg-white p-7 ring-1 ring-pine/10 sm:p-9">
            <h2 className="text-2xl font-black tracking-tight text-pine">
              {status.headline}
            </h2>
            <p className="mt-3 text-lg leading-relaxed text-ink-soft">{status.detail}</p>

            <dl className="mt-8 grid gap-4 text-sm sm:grid-cols-2">
              <div className="rounded-2xl bg-cream p-5">
                <dt className="font-mono text-xs font-bold tracking-[0.2em] text-ink-soft">
                  CUSTOMER ACCOUNT
                </dt>
                <dd className="mt-2 break-all font-mono text-xs text-ink-soft">
                  <a className="font-bold text-pine underline" href={explorerAccountUrl(booking.customerPublicKey)} target="_blank" rel="noreferrer">
                    {shortKey(booking.customerPublicKey)}
                  </a>
                </dd>
              </div>
              <div className="rounded-2xl bg-cream p-5">
                <dt className="font-mono text-xs font-bold tracking-[0.2em] text-ink-soft">
                  BUSINESS ACCOUNT
                </dt>
                <dd className="mt-2 break-all font-mono text-xs text-ink-soft">
                  <a className="font-bold text-pine underline" href={explorerAccountUrl(booking.merchantPublicKey)} target="_blank" rel="noreferrer">
                    {shortKey(booking.merchantPublicKey)}
                  </a>
                </dd>
              </div>
              <div className="rounded-2xl bg-cream p-5 sm:col-span-2">
                <dt className="font-mono text-xs font-bold tracking-[0.2em] text-ink-soft">
                  CLAIMABLE BALANCE ID
                </dt>
                <dd className="mt-2 break-all font-mono text-xs text-ink-soft">{booking.balanceId}</dd>
              </div>
            </dl>

            <div className="mt-7 flex flex-wrap gap-3">
              <a
                href={explorerTxUrl(booking.createTxHash)}
                target="_blank"
                rel="noreferrer"
                className="rounded-full border-2 border-pine/25 px-5 py-2.5 font-bold text-pine transition hover:bg-cream"
              >
                View lock transaction
              </a>
              <button
                type="button"
                onClick={copyLink}
                className="rounded-full border-2 border-pine/25 px-5 py-2.5 font-bold text-pine transition hover:bg-cream"
              >
                {copied ? "Link copied" : "Copy booking link"}
              </button>
              {booking.finalTxHash && (
                <a
                  href={explorerTxUrl(booking.finalTxHash)}
                  target="_blank"
                  rel="noreferrer"
                  className="rounded-full bg-pine px-5 py-2.5 font-black text-amber-soft"
                >
                  View final transaction
                </a>
              )}
            </div>
          </section>

          <section className="rounded-[2rem] bg-white p-7 ring-1 ring-pine/10 sm:p-9">
            <h2 className="text-2xl font-black tracking-tight text-pine">Rules timeline</h2>
            <p className="mt-2 leading-relaxed text-ink-soft">
              Encoded in the Stellar claimable balance itself. The network enforces these
              times, this page only explains them. Between cancellation deadline and
              service time, neither side can take the deposit.
            </p>
            <div className="mt-7">
              <RulesTimeline booking={booking} nowSec={nowSec} />
            </div>
          </section>
        </div>

        <aside className="relative h-fit overflow-hidden rounded-[2rem] bg-pine p-7 text-cream sm:p-8 lg:sticky lg:top-8">
          <div className="dot-grid absolute inset-0" aria-hidden />
          <div className="relative">
            <h2 className="text-2xl font-black tracking-tight">Act as</h2>
            <p className="mt-2 text-sm leading-relaxed text-cream/80">
              Demo honesty. Both testnet keys live in this browser, one person plays both
              sides. Production gives each side its own wallet.
            </p>
            <div className="mt-5 grid grid-cols-2 gap-2 rounded-full bg-white/10 p-1.5" role="tablist" aria-label="Choose role">
              {(["customer", "merchant"] as Role[]).map((option) => (
                <button
                  key={option}
                  type="button"
                  role="tab"
                  aria-selected={role === option}
                  onClick={() => setRole(option)}
                  className={`rounded-full px-4 py-3 font-black transition ${
                    role === option ? "bg-amber-bright text-pine-deep" : "text-cream hover:bg-white/10"
                  }`}
                >
                  {option === "merchant" ? "Business" : "Customer"}
                </button>
              ))}
            </div>

            {!demoKeys && (
              <p className="mt-5 rounded-2xl bg-white/10 p-4 text-sm leading-relaxed">
                Demo keys are not in this browser, actions are disabled here. Open this
                booking in the creating browser to claim or reclaim. Rules and proof stay
                public for anyone with the link.
              </p>
            )}

            {role === "customer" && (
              <div className="mt-6 space-y-4">
                {savedCode && !settled && (
                  <div className="rounded-2xl bg-white/10 p-5 text-center">
                    <p className="text-sm font-semibold text-cream/80">
                      Your completion code, give it after service
                    </p>
                    <p className="mt-2 text-4xl font-black tracking-[0.2em] text-amber-bright">{savedCode}</p>
                  </div>
                )}
                <button
                  type="button"
                  disabled={!demoKeys || !status.canCustomerReclaim || settled || Boolean(busy)}
                  onClick={() => void runClaim("reclaimed")}
                  className="w-full rounded-full bg-amber-bright px-6 py-4 text-lg font-black text-pine-deep shadow-[0_5px_0_#07271e] transition hover:translate-y-0.5 disabled:cursor-not-allowed disabled:opacity-50 disabled:shadow-none"
                >
                  Reclaim deposit
                </button>
                <p className="text-sm leading-relaxed text-cream/80">
                  {status.canCustomerReclaim
                    ? "Your reclaim window is open right now."
                    : "Reclaim opens before the cancellation deadline, then again after the grace window."}
                </p>
              </div>
            )}

            {role === "merchant" && (
              <div className="mt-6 space-y-4">
                <div>
                  <label htmlFor="completion-code" className="block text-sm font-black">
                    Customer completion code
                  </label>
                  <input
                    id="completion-code"
                    inputMode="numeric"
                    autoComplete="one-time-code"
                    placeholder="6 digit code"
                    value={codeInput}
                    onChange={(e) => setCodeInput(e.target.value.replace(/\D/g, "").slice(0, 6))}
                    className="mt-2 w-full rounded-xl border-2 border-white/20 bg-white px-4 py-3.5 text-center text-xl font-black tracking-[0.3em] text-ink outline-none focus:border-amber-bright"
                  />
                  <p className="mt-2 text-sm text-cream/80">
                    {codeInput.length === 0
                      ? "Ask the customer for the code after the work is done."
                      : codeOk
                        ? "Code matches."
                        : "Code does not match yet."}
                  </p>
                </div>
                <button
                  type="button"
                  disabled={!demoKeys || !status.canMerchantClaim || !codeOk || settled || Boolean(busy)}
                  onClick={() => void runClaim("claimed")}
                  className="w-full rounded-full bg-amber-bright px-6 py-4 text-lg font-black text-pine-deep shadow-[0_5px_0_#07271e] transition hover:translate-y-0.5 disabled:cursor-not-allowed disabled:opacity-50 disabled:shadow-none"
                >
                  Claim deposit
                </button>
                <p className="text-sm leading-relaxed text-cream/80">
                  {status.canMerchantClaim
                    ? "Service window open. Code is the app level gate, time rule is enforced on chain. Customer refuses the code, this MVP has no dispute path yet. That limit sits in the FAQ, README too."
                    : "Claim opens at service time. Early claims get rejected by Stellar itself."}
                </p>
              </div>
            )}

            {busy && (
              <p className="mt-5 rounded-2xl bg-white/10 p-4 font-semibold" role="status">
                <span className="mr-2 inline-block h-2.5 w-2.5 animate-pulse rounded-full bg-amber-bright" />
                {busy}
              </p>
            )}
            {error && (
              <p className="mt-5 rounded-2xl bg-red-100 p-4 font-semibold text-red-900" role="alert">
                {error}
              </p>
            )}
            {settled && (
              <p className="mt-5 rounded-2xl bg-amber-soft p-4 font-black text-pine">
                Settled. {status.headline}.
              </p>
            )}
          </div>
        </aside>
      </div>
    </div>
  );
}

export default function BookingPage() {
  return (
    <Suspense
      fallback={
        <div className="mx-auto w-full max-w-3xl px-5 py-20 sm:px-8">
          <p className="font-semibold text-ink-soft">Loading booking...</p>
        </div>
      }
    >
      <BookingView />
    </Suspense>
  );
}

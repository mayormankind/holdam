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
      <div className="mx-auto w-full max-w-3xl px-5 py-16 sm:px-8">
        <h1 className="text-3xl font-bold text-pine">No booking in this link</h1>
        <p className="mt-3 leading-relaxed text-ink-soft">
          This page needs a booking link created on the home page. The link carries the public
          booking rules, never any secret keys.
        </p>
        <Link
          href="/"
          className="mt-6 inline-block rounded-full bg-pine px-6 py-3 font-semibold text-amber-soft"
        >
          Create a booking deposit
        </Link>
      </div>
    );
  }

  if (!booking || !status) {
    return (
      <div className="mx-auto w-full max-w-3xl px-5 py-16 sm:px-8">
        <p className="text-ink-soft">Loading booking...</p>
      </div>
    );
  }

  const settled = Boolean(booking.finalStatus) || balanceExists === false;

  return (
    <div className="mx-auto w-full max-w-6xl px-5 pb-16 sm:px-8">
      <section className="py-8 sm:py-12">
        <p className="text-sm font-bold uppercase tracking-widest text-amber-warm">Booking deposit</p>
        <h1 className="mt-3 max-w-3xl text-3xl font-bold leading-tight tracking-tight text-pine sm:text-5xl">
          {booking.service}
        </h1>
        <p className="mt-3 text-lg text-ink-soft">
          {booking.businessName} · booked by {booking.customerName}
        </p>
        <div className="mt-6 max-w-2xl rounded-2xl border border-amber-warm/40 bg-amber-soft/60 p-4 text-sm leading-relaxed text-ink">
          <span className="font-bold text-pine">Demo mode.</span> Stellar testnet only, no
          real money. Refresh is safe, deadlines are fixed times and the countdown is only
          a display. In a different browser the rules and proof load, but actions stay
          disabled because demo keys live in the browser that created this booking.
          Production uses each party wallet.
        </div>
      </section>

      <div className="grid gap-6 lg:grid-cols-[1fr_400px]">
        <div className="space-y-6">
          <section className="rounded-3xl border border-pine/10 bg-white p-6 shadow-sm sm:p-8">
            <div className="flex flex-wrap items-start justify-between gap-4">
              <div>
                <p className="text-sm font-semibold text-ink-soft">Deposit locked</p>
                <p className="mt-1 text-4xl font-bold text-pine">
                  {booking.amountXlm} <span className="text-xl">test XLM</span>
                </p>
              </div>
              <span className="rounded-full bg-amber-soft px-4 py-1.5 text-sm font-bold text-pine">
                {status.headline}
              </span>
            </div>
            <p className="mt-4 leading-relaxed text-ink-soft">{status.detail}</p>

            <dl className="mt-6 grid gap-4 text-sm sm:grid-cols-2">
              <div className="rounded-2xl bg-cream p-4">
                <dt className="font-semibold text-pine">Customer account</dt>
                <dd className="mt-1 break-all font-mono text-xs text-ink-soft">
                  <a className="underline" href={explorerAccountUrl(booking.customerPublicKey)} target="_blank" rel="noreferrer">
                    {shortKey(booking.customerPublicKey)}
                  </a>
                </dd>
              </div>
              <div className="rounded-2xl bg-cream p-4">
                <dt className="font-semibold text-pine">Business account</dt>
                <dd className="mt-1 break-all font-mono text-xs text-ink-soft">
                  <a className="underline" href={explorerAccountUrl(booking.merchantPublicKey)} target="_blank" rel="noreferrer">
                    {shortKey(booking.merchantPublicKey)}
                  </a>
                </dd>
              </div>
              <div className="rounded-2xl bg-cream p-4 sm:col-span-2">
                <dt className="font-semibold text-pine">Claimable balance ID</dt>
                <dd className="mt-1 break-all font-mono text-xs text-ink-soft">{booking.balanceId}</dd>
              </div>
            </dl>

            <div className="mt-6 flex flex-wrap gap-3">
              <a
                href={explorerTxUrl(booking.createTxHash)}
                target="_blank"
                rel="noreferrer"
                className="rounded-full border border-pine/25 px-5 py-2.5 font-semibold text-pine"
              >
                View lock transaction
              </a>
              <button
                type="button"
                onClick={copyLink}
                className="rounded-full border border-pine/25 px-5 py-2.5 font-semibold text-pine"
              >
                {copied ? "Link copied" : "Copy booking link"}
              </button>
              {booking.finalTxHash && (
                <a
                  href={explorerTxUrl(booking.finalTxHash)}
                  target="_blank"
                  rel="noreferrer"
                  className="rounded-full bg-pine px-5 py-2.5 font-semibold text-amber-soft"
                >
                  View final transaction
                </a>
              )}
            </div>
          </section>

          <section className="rounded-3xl border border-pine/10 bg-white p-6 shadow-sm sm:p-8">
            <h2 className="text-xl font-bold text-pine">Rules timeline</h2>
            <p className="mt-1 text-sm text-ink-soft">
              These times are encoded in the Stellar claimable balance itself. The network
              enforces them, this page only explains them. Between the cancellation
              deadline and service time, neither side can take the deposit. That locked
              period protects the date.
            </p>
            <div className="mt-6">
              <RulesTimeline booking={booking} nowSec={nowSec} />
            </div>
          </section>
        </div>

        <aside className="h-fit rounded-3xl bg-pine p-6 text-cream shadow-sm sm:p-7">
          <h2 className="text-xl font-bold">Act as</h2>
          <p className="mt-1 text-sm leading-relaxed text-cream/80">
            Demo honesty. Both testnet keys live in this browser, so one person can play both
            sides. In production each side signs with its own wallet.
          </p>
          <div className="mt-4 grid grid-cols-2 gap-2 rounded-full bg-white/10 p-1.5">
            {(["customer", "merchant"] as Role[]).map((option) => (
              <button
                key={option}
                type="button"
                onClick={() => setRole(option)}
                className={`rounded-full px-4 py-2.5 font-semibold capitalize transition ${
                  role === option ? "bg-amber-soft text-pine" : "text-cream hover:bg-white/10"
                }`}
              >
                {option === "merchant" ? "Business" : "Customer"}
              </button>
            ))}
          </div>

          {!demoKeys && (
            <p className="mt-5 rounded-2xl bg-white/10 p-4 text-sm leading-relaxed">
              Demo keys are not in this browser, so actions are disabled here. Open this booking
              in the browser that created it to claim or reclaim. The rules and proof above stay
              public for anyone with the link.
            </p>
          )}

          {role === "customer" && (
            <div className="mt-6 space-y-4">
              {savedCode && !settled && (
                <div className="rounded-2xl bg-white/10 p-4">
                  <p className="text-sm text-cream/80">Your completion code, give it after service</p>
                  <p className="mt-1 text-3xl font-bold tracking-[0.2em] text-amber-soft">{savedCode}</p>
                </div>
              )}
              <button
                type="button"
                disabled={!demoKeys || !status.canCustomerReclaim || settled || Boolean(busy)}
                onClick={() => void runClaim("reclaimed")}
                className="w-full rounded-full bg-amber-warm px-6 py-3.5 font-bold text-white transition hover:bg-amber-600 disabled:cursor-not-allowed disabled:opacity-50"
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
                <label htmlFor="completion-code" className="block text-sm font-semibold">
                  Customer completion code
                </label>
                <input
                  id="completion-code"
                  inputMode="numeric"
                  autoComplete="one-time-code"
                  placeholder="6 digit code"
                  value={codeInput}
                  onChange={(e) => setCodeInput(e.target.value.replace(/\D/g, "").slice(0, 6))}
                  className="mt-2 w-full rounded-xl border border-white/20 bg-white px-4 py-3 text-lg font-bold tracking-[0.2em] text-ink outline-none focus:ring-2 focus:ring-amber-warm/50"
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
                className="w-full rounded-full bg-amber-warm px-6 py-3.5 font-bold text-white transition hover:bg-amber-600 disabled:cursor-not-allowed disabled:opacity-50"
              >
                Claim deposit
              </button>
              <p className="text-sm leading-relaxed text-cream/80">
                {status.canMerchantClaim
                  ? "Service window is open. The code is the app level gate, the time rule is enforced on chain. If the customer refuses the code, this MVP has no dispute path yet, that limit is named in the FAQ and README."
                  : "Claim opens at service time. Early claims are rejected by Stellar itself."}
              </p>
            </div>
          )}

          {busy && (
            <p className="mt-5 rounded-2xl bg-white/10 p-4 text-sm font-medium" role="status">
              <span className="mr-2 inline-block h-2.5 w-2.5 animate-pulse rounded-full bg-amber-warm" />
              {busy}
            </p>
          )}
          {error && (
            <p className="mt-5 rounded-2xl bg-red-100 p-4 text-sm font-medium text-red-900" role="alert">
              {error}
            </p>
          )}
          {settled && (
            <p className="mt-5 rounded-2xl bg-amber-soft p-4 font-semibold text-pine">
              Settled. {status.headline}.
            </p>
          )}
        </aside>
      </div>
    </div>
  );
}

export default function BookingPage() {
  return (
    <Suspense
      fallback={
        <div className="mx-auto w-full max-w-3xl px-5 py-16 sm:px-8">
          <p className="text-ink-soft">Loading booking...</p>
        </div>
      }
    >
      <BookingView />
    </Suspense>
  );
}

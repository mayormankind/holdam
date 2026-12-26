"use client";

import { useState } from "react";
import Link from "next/link";
import {
  encodeBooking,
  generateCompletionCode,
  hashCompletionCode,
  validateWindows,
  type Booking,
} from "@/lib/booking";
import {
  createDeposit,
  explorerTxUrl,
  friendlyError,
  fundWithFriendbot,
  generateDemoKeypair,
} from "@/lib/stellar";
import { saveBooking, saveCompletionCode, saveDemoKeys } from "@/lib/storage";

type CreateStep = "idle" | "accounts" | "funding" | "locking" | "pending" | "done" | "error";

const stepLabels: Record<Exclude<CreateStep, "idle" | "error">, string> = {
  accounts: "Generating demo accounts in your browser",
  funding: "Funding demo accounts with testnet XLM",
  locking: "Locking the deposit on Stellar",
  pending: "Waiting for Stellar to confirm. Same transaction, safe to wait",
  done: "Deposit locked",
};

export default function Home() {
  const [businessName, setBusinessName] = useState("Ammy Small Chops, Lagos");
  const [service, setService] = useState("Small chops for 100 guests, Saturday party");
  const [customerName, setCustomerName] = useState("Adaeze");
  const [amountXlm, setAmountXlm] = useState("25");
  const [cancelMinutes, setCancelMinutes] = useState(5);
  const [serviceMinutes, setServiceMinutes] = useState(10);
  const [graceMinutes, setGraceMinutes] = useState(20);
  const [step, setStep] = useState<CreateStep>("idle");
  const [error, setError] = useState<string | null>(null);
  const [created, setCreated] = useState<{ booking: Booking; code: string } | null>(null);

  const busy = step !== "idle" && step !== "done" && step !== "error";

  async function handleCreate(event: React.FormEvent) {
    event.preventDefault();
    setError(null);
    setCreated(null);

    const validation = validateWindows({ amountXlm, cancelMinutes, serviceMinutes, graceMinutes });
    if (validation) {
      setError(validation);
      setStep("error");
      return;
    }
    if (!businessName.trim() || !service.trim() || !customerName.trim()) {
      setError("Fill in the business, the service and the customer name.");
      setStep("error");
      return;
    }

    try {
      setStep("accounts");
      const customer = generateDemoKeypair();
      const merchant = generateDemoKeypair();
      const code = generateCompletionCode();
      const completionCodeHash = await hashCompletionCode(code);

      setStep("funding");
      await Promise.all([
        fundWithFriendbot(customer.publicKey()),
        fundWithFriendbot(merchant.publicKey()),
      ]);

      const nowSec = Math.floor(Date.now() / 1000);
      const windows = {
        cancelDeadline: nowSec + cancelMinutes * 60,
        serviceTime: nowSec + serviceMinutes * 60,
        graceDeadline: nowSec + graceMinutes * 60,
      };

      setStep("locking");
      const deposit = await createDeposit({
        customer,
        merchantPublicKey: merchant.publicKey(),
        amountXlm,
        windows,
        onPending: () => setStep("pending"),
      });

      const booking: Booking = {
        id: crypto.randomUUID(),
        businessName: businessName.trim(),
        service: service.trim(),
        customerName: customerName.trim(),
        amountXlm,
        ...windows,
        customerPublicKey: customer.publicKey(),
        merchantPublicKey: merchant.publicKey(),
        balanceId: deposit.balanceId,
        createTxHash: deposit.txHash,
        completionCodeHash,
        createdAt: nowSec,
      };

      saveDemoKeys(booking.id, {
        customerSecret: customer.secret(),
        merchantSecret: merchant.secret(),
      });
      saveCompletionCode(booking.id, code);
      saveBooking(booking);
      setCreated({ booking, code });
      setStep("done");
    } catch (err) {
      setError(friendlyError(err));
      setStep("error");
    }
  }

  const inputClass =
    "w-full rounded-xl border border-pine/20 bg-white px-4 py-3 text-base text-ink outline-none transition focus:border-amber-warm focus:ring-2 focus:ring-amber-warm/30";
  const labelClass = "block text-sm font-semibold text-pine";

  return (
    <div className="mx-auto w-full max-w-6xl px-5 pb-16 sm:px-8">
      <section className="py-10 sm:py-16">
        <p className="text-sm font-bold uppercase tracking-widest text-amber-warm">
          For caterers, rentals, salons and halls
        </p>
        <h1 className="mt-4 max-w-3xl text-4xl font-bold leading-[1.05] tracking-tight text-pine sm:text-6xl">
          Booking deposits neither side can run away with.
        </h1>
        <p className="mt-6 max-w-2xl text-lg leading-relaxed text-ink-soft">
          A customer books your Saturday. You want a deposit before you hold the date.
          The customer fears paying into thin air. Holdam locks the deposit on Stellar,
          where the agreed rules, not trust, decide when each side can take it.
        </p>
        <div className="mt-8 flex flex-wrap gap-3">
          <a
            href="#create"
            className="rounded-full bg-pine px-6 py-3 font-semibold text-amber-soft transition hover:bg-pine-soft"
          >
            Try a booking deposit
          </a>
          <a
            href="#how"
            className="rounded-full border border-pine/25 bg-white/70 px-6 py-3 font-semibold text-pine transition hover:bg-white"
          >
            How the rules work
          </a>
        </div>
        <p className="mt-4 text-sm text-ink-soft">
          Live on Stellar testnet. No wallet needed for this demo, no real money moves.
        </p>
      </section>

      <section id="how" className="grid gap-5 py-6 sm:grid-cols-3">
        {[
          {
            title: "1. Customer locks the deposit",
            body: "The money sits in a Stellar claimable balance. It belongs to nobody until a rule opens.",
          },
          {
            title: "2. Time guards both sides",
            body: "Customer can reclaim before the cancellation deadline. Business cannot claim before service time. The network rejects early claims.",
          },
          {
            title: "3. Code confirms the work",
            body: "After service, the customer gives a completion code and the business claims. If the business no-shows, the customer reclaims after grace.",
          },
        ].map((card) => (
          <article
            key={card.title}
            className="rounded-3xl border border-pine/10 bg-white/80 p-6 shadow-sm"
          >
            <h2 className="text-lg font-bold text-pine">{card.title}</h2>
            <p className="mt-2 leading-relaxed text-ink-soft">{card.body}</p>
          </article>
        ))}
      </section>

      <section className="mt-10 grid gap-8 lg:grid-cols-[1fr_420px]">
        <div className="rounded-3xl bg-pine p-7 text-cream sm:p-9">
          <h2 className="text-2xl font-bold sm:text-3xl">The trust problem is daily bread</h2>
          <p className="mt-4 leading-relaxed text-cream/85">
            Small businesses in Nigeria hold dates on promises. Customers send deposits to
            strangers and pray. A no-show costs the business a full Saturday. A vanished
            vendor costs the customer the party itself.
          </p>
          <p className="mt-4 leading-relaxed text-cream/85">
            Holdam replaces screenshots and hope with rules both sides can see before money
            moves. Every lock, claim and reclaim is a Stellar transaction anyone can verify.
          </p>
          <ul className="mt-6 space-y-3 text-cream/90">
            <li className="flex gap-3">
              <span className="mt-1 h-2 w-2 shrink-0 rounded-full bg-amber-warm" />
              Early claim attempts are rejected by the Stellar network itself.
            </li>
            <li className="flex gap-3">
              <span className="mt-1 h-2 w-2 shrink-0 rounded-full bg-amber-warm" />
              Fees are a fraction of a kobo at testnet scale, 0.00001 XLM per transaction.
            </li>
            <li className="flex gap-3">
              <span className="mt-1 h-2 w-2 shrink-0 rounded-full bg-amber-warm" />
              Real bookings would use days and stablecoins. This demo uses minutes and test XLM.
            </li>
          </ul>
        </div>

        <div id="create" className="rounded-3xl border border-pine/10 bg-white p-6 shadow-sm sm:p-7">
          <h2 className="text-xl font-bold text-pine">Create a booking deposit</h2>
          <p className="mt-1 text-sm text-ink-soft">
            Preset with a Lagos caterer example. Change anything, then lock it on testnet.
          </p>

          {created ? (
            <div className="mt-6 space-y-4">
              <div className="rounded-2xl bg-amber-soft p-5">
                <p className="font-bold text-pine">Deposit locked on Stellar testnet</p>
                <p className="mt-2 text-sm text-ink-soft">
                  Customer completion code. The customer gives this to the business after the
                  service is done.
                </p>
                <p className="mt-2 text-4xl font-bold tracking-[0.2em] text-pine">{created.code}</p>
              </div>
              <p className="break-all text-sm text-ink-soft">
                Lock transaction{" "}
                <a
                  className="font-semibold text-pine underline"
                  href={explorerTxUrl(created.booking.createTxHash)}
                  target="_blank"
                  rel="noreferrer"
                >
                  view on Stellar explorer
                </a>
              </p>
              <Link
                href={`/booking?d=${encodeBooking(created.booking)}`}
                className="block rounded-full bg-pine px-6 py-3 text-center font-semibold text-amber-soft transition hover:bg-pine-soft"
              >
                Open the booking page
              </Link>
              <button
                type="button"
                onClick={() => {
                  setCreated(null);
                  setStep("idle");
                }}
                className="w-full rounded-full border border-pine/25 px-6 py-3 font-semibold text-pine"
              >
                Create another booking
              </button>
            </div>
          ) : (
            <form onSubmit={handleCreate} className="mt-6 space-y-4">
              <div>
                <label htmlFor="business" className={labelClass}>Business name</label>
                <input id="business" className={inputClass} value={businessName} onChange={(e) => setBusinessName(e.target.value)} />
              </div>
              <div>
                <label htmlFor="service" className={labelClass}>Service booked</label>
                <input id="service" className={inputClass} value={service} onChange={(e) => setService(e.target.value)} />
              </div>
              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label htmlFor="customer" className={labelClass}>Customer name</label>
                  <input id="customer" className={inputClass} value={customerName} onChange={(e) => setCustomerName(e.target.value)} />
                </div>
                <div>
                  <label htmlFor="amount" className={labelClass}>Deposit, test XLM</label>
                  <input id="amount" className={inputClass} inputMode="decimal" value={amountXlm} onChange={(e) => setAmountXlm(e.target.value)} />
                </div>
              </div>
              <div className="grid grid-cols-3 gap-3">
                <div>
                  <label htmlFor="cancel" className={labelClass}>Cancel by, mins</label>
                  <input id="cancel" type="number" min={1} className={inputClass} value={cancelMinutes} onChange={(e) => setCancelMinutes(Number(e.target.value))} />
                </div>
                <div>
                  <label htmlFor="service-time" className={labelClass}>Service in, mins</label>
                  <input id="service-time" type="number" min={2} className={inputClass} value={serviceMinutes} onChange={(e) => setServiceMinutes(Number(e.target.value))} />
                </div>
                <div>
                  <label htmlFor="grace" className={labelClass}>Grace ends, mins</label>
                  <input id="grace" type="number" min={3} className={inputClass} value={graceMinutes} onChange={(e) => setGraceMinutes(Number(e.target.value))} />
                </div>
              </div>
              <p className="text-sm text-ink-soft">
                Minutes keep the demo clickable. A real caterer booking would cancel by
                Wednesday, serve on Saturday, and end grace on Monday.
              </p>

              {busy && (
                <div className="rounded-2xl bg-cream p-4 text-sm font-medium text-pine" role="status">
                  <span className="mr-2 inline-block h-2.5 w-2.5 animate-pulse rounded-full bg-amber-warm" />
                  {stepLabels[step as keyof typeof stepLabels]}
                </div>
              )}
              {error && (
                <div className="rounded-2xl bg-red-50 p-4 text-sm font-medium text-red-900" role="alert">
                  {error}
                </div>
              )}

              <button
                type="submit"
                disabled={busy}
                className="w-full rounded-full bg-pine px-6 py-3.5 font-semibold text-amber-soft transition hover:bg-pine-soft disabled:cursor-not-allowed disabled:opacity-60"
              >
                {busy ? "Locking deposit..." : "Lock deposit on Stellar testnet"}
              </button>
              <p className="text-xs leading-relaxed text-ink-soft">
                Demo accounts are generated in your browser and funded by friendbot. Their
                testnet keys stay in localStorage on this device only.
              </p>
            </form>
          )}
        </div>
      </section>
    </div>
  );
}

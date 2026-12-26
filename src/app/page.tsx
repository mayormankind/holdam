"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import {
  encodeBooking,
  formatTime,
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
import { clearDemoData, saveBooking, saveCompletionCode, saveDemoKeys } from "@/lib/storage";

type CreateStep = "idle" | "accounts" | "funding" | "locking" | "pending" | "done" | "error";

const stepLabels: Record<Exclude<CreateStep, "idle" | "error">, string> = {
  accounts: "Generating demo accounts in your browser",
  funding: "Funding demo accounts with testnet XLM",
  locking: "Locking the deposit on Stellar",
  pending: "Waiting for Stellar to confirm. Same transaction, safe to wait",
  done: "Deposit locked",
};

const faqs = [
  {
    q: "What happens if the business does not show up?",
    a: "The business never claims. After the grace window ends, the customer reclaim opens again and the customer takes the full deposit back. No begging, no screenshots.",
  },
  {
    q: "What happens if the customer cancels?",
    a: "Before the cancellation deadline, the customer reclaims the full deposit. After that deadline the deposit stays locked until service time, so the business can hold the date with confidence. That locked period is the point.",
  },
  {
    q: "What if the customer refuses to give the completion code?",
    a: "Honest limit of this MVP. Holdam v1 covers completion and no-show protection, not dispute arbitration. The business claim in this app needs the code, so a refusal blocks the claim here and the customer reclaim opens after grace. A production version needs a confirmation deadline with evidence and a dispute path. We would rather name that gap than pretend it is solved.",
  },
  {
    q: "Can a customer dispute poor quality service?",
    a: "Not in this MVP. Completion is not the same as satisfactory completion. Holdam v1 answers did the service happen, not was it good. Quality disputes need humans, evidence and an arbiter path in v2.",
  },
  {
    q: "What if the booking details change?",
    a: "The locked rules cannot be edited after the deposit is created. Before the cancellation deadline, the customer can reclaim and create a fresh booking with the new terms. After that deadline, both sides live with the agreed rules until service or grace.",
  },
  {
    q: "Can I get my money back?",
    a: "Yes, on the paths the rules allow. Before the cancellation deadline, or after the grace window if the business never claimed. Between the deadline and service time, neither side can take the deposit. That is what protects the date.",
  },
  {
    q: "Do I need a crypto wallet?",
    a: "Not for this demo. Holdam generates throwaway testnet accounts in your browser and funds them with test XLM that has no real value. In production each side would sign with its own wallet, customer on their phone, business on theirs. Nobody would hold the other side key.",
  },
  {
    q: "What happens when I refresh the page?",
    a: "Nothing resets. Deadlines are fixed times saved in the booking link, the countdown is only a display. Refresh in the same browser and your demo keys, code and status are still there. Open the link in a different browser and you can see the rules and proof, but claim and reclaim stay disabled because the demo keys live in the browser that created the booking.",
  },
];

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
  const [resetArmed, setResetArmed] = useState(false);
  const [resetDone, setResetDone] = useState(false);
  const [nowSec, setNowSec] = useState(0);

  useEffect(() => {
    const tick = () => setNowSec(Math.floor(Date.now() / 1000));
    const first = setTimeout(tick, 0);
    const timer = setInterval(tick, 1000);
    return () => {
      clearTimeout(first);
      clearInterval(timer);
    };
  }, []);

  const busy = step !== "idle" && step !== "done" && step !== "error";
  const cancelAt = nowSec + cancelMinutes * 60;
  const serviceAt = nowSec + serviceMinutes * 60;
  const graceAt = nowSec + graceMinutes * 60;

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

      const createdSec = Math.floor(Date.now() / 1000);
      const windows = {
        cancelDeadline: createdSec + cancelMinutes * 60,
        serviceTime: createdSec + serviceMinutes * 60,
        graceDeadline: createdSec + graceMinutes * 60,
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
        createdAt: createdSec,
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
          Agree the terms. Lock the deposit. The agreed rules, not trust, decide when the
          money is released or returned. A customer books your Saturday, you hold the date
          without fear, the customer pays without praying. Powered by Stellar, where early
          claims are rejected by the network itself.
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
        <div className="mt-8 max-w-2xl rounded-2xl border border-amber-warm/40 bg-amber-soft/60 p-4 text-sm leading-relaxed text-ink">
          <span className="font-bold text-pine">Demo mode.</span> Stellar testnet only, no
          real money moves. Throwaway demo keys live in this browser only so you can play
          both sides. In production each side signs with its own wallet.
        </div>
      </section>

      <section id="how" className="py-6">
        <h2 className="text-2xl font-bold text-pine sm:text-3xl">How Holdam works</h2>
        <div className="mt-6 grid gap-5 sm:grid-cols-2 lg:grid-cols-4">
          {[
            {
              title: "1. Agree the booking",
              body: "Business, service, deposit, cancellation deadline, service time. Both sides see the rules before money moves.",
            },
            {
              title: "2. Secure the deposit",
              body: "Customer locks the amount. It belongs to nobody until a rule opens. Screenshots and hope retire here.",
            },
            {
              title: "3. Complete the booking",
              body: "Business does the work. Customer confirms with a six digit completion code only they hold.",
            },
            {
              title: "4. Release or reclaim",
              body: "Business claims with the code after service. No-show or early cancellation, customer reclaims on the rule path.",
            },
          ].map((card) => (
            <article
              key={card.title}
              className="rounded-3xl border border-pine/10 bg-white/80 p-6 shadow-sm"
            >
              <h3 className="text-lg font-bold text-pine">{card.title}</h3>
              <p className="mt-2 leading-relaxed text-ink-soft">{card.body}</p>
            </article>
          ))}
        </div>
      </section>

      <section className="py-10">
        <h2 className="text-2xl font-bold text-pine sm:text-3xl">Protection rules, plainly</h2>
        <p className="mt-3 max-w-2xl leading-relaxed text-ink-soft">
          Three paths. No fourth path where somebody quietly takes the money early.
        </p>
        <div className="mt-6 grid gap-5 md:grid-cols-3">
          <article className="rounded-3xl bg-pine p-6 text-cream">
            <h3 className="text-lg font-bold">Booking goes well</h3>
            <p className="mt-2 leading-relaxed text-cream/85">
              Service happens. Customer gives the completion code. Business claims the
              deposit at or after service time.
            </p>
          </article>
          <article className="rounded-3xl border border-pine/10 bg-white p-6 shadow-sm">
            <h3 className="text-lg font-bold text-pine">Customer cancels early</h3>
            <p className="mt-2 leading-relaxed text-ink-soft">
              Before the cancellation deadline, customer reclaims the full deposit. After
              that deadline, neither side can take it until service time. That locked period
              protects the date.
            </p>
          </article>
          <article className="rounded-3xl border border-pine/10 bg-white p-6 shadow-sm">
            <h3 className="text-lg font-bold text-pine">Business no-shows</h3>
            <p className="mt-2 leading-relaxed text-ink-soft">
              Business never claims. After the grace window ends, customer reclaim opens
              again. A vanished vendor does not keep the deposit too.
            </p>
          </article>
        </div>
        <div className="mt-6 flex flex-wrap items-center gap-x-3 gap-y-2 rounded-2xl bg-cream-deep/60 px-5 py-4 text-sm font-semibold text-pine">
          <span>Your browser signs</span>
          <span aria-hidden className="text-amber-warm">→</span>
          <span>Horizon submits</span>
          <span aria-hidden className="text-amber-warm">→</span>
          <span>Stellar enforces the time rules</span>
          <span className="w-full font-normal text-ink-soft sm:w-auto">
            No Holdam server holds the deposit or your keys.
          </span>
        </div>
      </section>

      <section className="mt-4 grid gap-8 lg:grid-cols-[1fr_440px]">
        <div className="space-y-6">
          <div className="rounded-3xl bg-pine p-7 text-cream sm:p-9">
            <h2 className="text-2xl font-bold sm:text-3xl">The trust problem is daily bread</h2>
            <p className="mt-4 leading-relaxed text-cream/85">
              Small businesses in Nigeria hold dates on promises. Customers send deposits to
              strangers and pray. A no-show costs the business a full Saturday. A vanished
              vendor costs the customer the party itself.
            </p>
            <p className="mt-4 leading-relaxed text-cream/85">
              Holdam replaces screenshots and hope with rules both sides can see before money
              moves. Every lock, claim and reclaim is a Stellar transaction anyone can
              verify.
            </p>
            <ul className="mt-6 space-y-3 text-cream/90">
              <li className="flex gap-3">
                <span className="mt-1 h-2 w-2 shrink-0 rounded-full bg-amber-warm" />
                Early claim attempts are rejected by the Stellar network itself.
              </li>
              <li className="flex gap-3">
                <span className="mt-1 h-2 w-2 shrink-0 rounded-full bg-amber-warm" />
                Built on transparent rules, powered by Stellar claimable balances.
              </li>
              <li className="flex gap-3">
                <span className="mt-1 h-2 w-2 shrink-0 rounded-full bg-amber-warm" />
                Real bookings would use days and stablecoins. This demo uses minutes and test
                XLM.
              </li>
            </ul>
          </div>

          <div className="rounded-3xl border border-pine/10 bg-white p-6 shadow-sm sm:p-7">
            <h2 className="text-xl font-bold text-pine">Judge path, two minutes</h2>
            <ol className="mt-4 list-decimal space-y-2 pl-5 leading-relaxed text-ink-soft">
              <li>Keep the Lagos caterer preset or edit it, review the summary, lock the deposit.</li>
              <li>Open the booking page. Note the completion code, status and explorer link.</li>
              <li>As Customer, reclaim inside the cancellation window. That proves the refund path.</li>
              <li>
                Create a second booking with short windows, wait for service time, switch to
                Business, enter the code, claim. Open both explorer links to verify on chain.
              </li>
            </ol>
          </div>
        </div>

        <div id="create" className="h-fit rounded-3xl border border-pine/10 bg-white p-6 shadow-sm sm:p-7">
          <h2 className="text-xl font-bold text-pine">Create a protected booking</h2>
          <p className="mt-1 text-sm text-ink-soft">
            Testnet demo with a Lagos caterer preset. Change anything, review the summary,
            then lock it.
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
              <div className="grid grid-cols-1 gap-3 min-[420px]:grid-cols-2">
                <div>
                  <label htmlFor="customer" className={labelClass}>Customer name</label>
                  <input id="customer" className={inputClass} value={customerName} onChange={(e) => setCustomerName(e.target.value)} />
                </div>
                <div>
                  <label htmlFor="amount" className={labelClass}>Booking deposit</label>
                  <input id="amount" className={inputClass} inputMode="decimal" value={amountXlm} onChange={(e) => setAmountXlm(e.target.value)} />
                  <p className="mt-1 text-xs text-ink-soft">Test XLM, no real value.</p>
                </div>
              </div>

              <fieldset className="space-y-3">
                <legend className="text-sm font-semibold text-pine">Booking conditions</legend>
                <p className="text-sm text-ink-soft">
                  Demo uses minutes so you can click through. Real bookings use dates, cancel
                  by Wednesday, serve on Saturday, grace ends Monday.
                </p>
                <div>
                  <label htmlFor="cancel" className={labelClass}>
                    Cancellation deadline, minutes from now
                  </label>
                  <input id="cancel" type="number" min={1} className={inputClass} value={cancelMinutes} onChange={(e) => setCancelMinutes(Number(e.target.value))} />
                  <p className="mt-1 text-xs text-ink-soft">
                    Customer can reclaim until {nowSec ? formatTime(cancelAt) : "the deadline you set"}.
                  </p>
                </div>
                <div>
                  <label htmlFor="service-time" className={labelClass}>
                    Service time, minutes from now
                  </label>
                  <input id="service-time" type="number" min={2} className={inputClass} value={serviceMinutes} onChange={(e) => setServiceMinutes(Number(e.target.value))} />
                  <p className="mt-1 text-xs text-ink-soft">
                    Business can claim from {nowSec ? formatTime(serviceAt) : "service time"} with the completion code.
                  </p>
                </div>
                <div>
                  <label htmlFor="grace" className={labelClass}>
                    No-show grace ends, minutes from now
                  </label>
                  <input id="grace" type="number" min={3} className={inputClass} value={graceMinutes} onChange={(e) => setGraceMinutes(Number(e.target.value))} />
                  <p className="mt-1 text-xs text-ink-soft">
                    If the business never claims, customer reclaims after {nowSec ? formatTime(graceAt) : "grace ends"}.
                  </p>
                </div>
              </fieldset>

              <div className="rounded-2xl bg-cream p-4 text-sm leading-relaxed">
                <p className="font-bold text-pine">Review before you lock</p>
                <ul className="mt-2 space-y-1.5 text-ink-soft">
                  <li>
                    <span className="font-semibold text-pine">{customerName || "Customer"}</span>{" "}
                    locks{" "}
                    <span className="font-semibold text-pine">{amountXlm || "0"} test XLM</span>{" "}
                    for {service || "the service"} with {businessName || "the business"}.
                  </li>
                  <li>Cancel and reclaim in full until {nowSec ? formatTime(cancelAt) : "the cancellation deadline"}.</li>
                  <li>
                    Locked period after that. Neither side can take the deposit until{" "}
                    {nowSec ? formatTime(serviceAt) : "service time"}.
                  </li>
                  <li>Business claims from {nowSec ? formatTime(serviceAt) : "service time"} with the completion code.</li>
                  <li>Business no-shows, customer reclaims after {nowSec ? formatTime(graceAt) : "grace ends"}.</li>
                </ul>
                <p className="mt-2 text-xs text-ink-soft">
                  These conditions are written into Stellar when you lock. They cannot be
                  edited after.
                </p>
              </div>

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
                testnet keys stay in localStorage on this device only, never on a server.
              </p>
            </form>
          )}
        </div>
      </section>

      <section className="py-12">
        <h2 className="text-2xl font-bold text-pine sm:text-3xl">Questions both sides ask</h2>
        <div className="mt-6 grid gap-4 md:grid-cols-2">
          {faqs.map((faq) => (
            <article
              key={faq.q}
              className="rounded-3xl border border-pine/10 bg-white/80 p-6 shadow-sm"
            >
              <h3 className="font-bold text-pine">{faq.q}</h3>
              <p className="mt-2 leading-relaxed text-ink-soft">{faq.a}</p>
            </article>
          ))}
        </div>
      </section>

      <section className="rounded-3xl border border-pine/10 bg-white p-6 shadow-sm sm:p-7">
        <h2 className="text-xl font-bold text-pine">Reset demo</h2>
        <p className="mt-2 max-w-2xl leading-relaxed text-ink-soft">
          Clears demo keys, completion codes and booking records from this browser. Warning,
          after reset this app can no longer claim or reclaim testnet deposits created here,
          because the demo keys are gone. The deposits still exist on Stellar testnet.
        </p>
        {resetDone ? (
          <p className="mt-4 font-semibold text-pine" role="status">
            Demo data cleared from this browser.
          </p>
        ) : resetArmed ? (
          <div className="mt-4 flex flex-wrap gap-3">
            <button
              type="button"
              onClick={() => {
                clearDemoData();
                setResetDone(true);
                setResetArmed(false);
                setCreated(null);
                setStep("idle");
              }}
              className="rounded-full bg-red-700 px-6 py-3 font-semibold text-white"
            >
              Yes, clear demo data
            </button>
            <button
              type="button"
              onClick={() => setResetArmed(false)}
              className="rounded-full border border-pine/25 px-6 py-3 font-semibold text-pine"
            >
              Keep my demo data
            </button>
          </div>
        ) : (
          <button
            type="button"
            onClick={() => setResetArmed(true)}
            className="mt-4 rounded-full border border-pine/25 px-6 py-3 font-semibold text-pine"
          >
            Reset demo data
          </button>
        )}
      </section>
    </div>
  );
}

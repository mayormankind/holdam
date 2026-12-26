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
  const [openFaq, setOpenFaq] = useState<number | null>(0);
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
    "w-full rounded-xl border-2 border-pine/15 bg-paper px-4 py-3 text-base text-ink outline-none transition focus:border-amber-warm focus:ring-4 focus:ring-amber-warm/20";
  const labelClass = "mb-1.5 block text-sm font-bold text-pine";

  const marqueeItems = [
    "Caterers",
    "Car rentals",
    "Salons",
    "Event halls",
    "Photographers",
    "Event planners",
    "Makeup artists",
    "Cake makers",
  ];

  return (
    <div className="w-full overflow-x-clip">
      {/* HERO, poster block */}
      <section className="relative bg-pine text-cream">
        <div className="dot-grid absolute inset-0" aria-hidden />
        <div
          className="absolute -right-32 -top-32 h-96 w-96 rounded-full border-[36px] border-amber-bright/20"
          aria-hidden
        />
        <div className="relative mx-auto grid w-full max-w-7xl items-center gap-14 px-5 pb-20 pt-12 sm:px-8 lg:grid-cols-[1.05fr_0.95fr] lg:pb-28 lg:pt-20">
          <div>
            <p className="inline-block rounded-full bg-amber-bright px-4 py-1.5 text-sm font-black text-pine-deep">
              For caterers, rentals, salons and halls
            </p>
            <h1 className="mt-6 text-[clamp(2.9rem,8vw,5.6rem)] font-black leading-[0.98] tracking-tight">
              Booking deposits{" "}
              <span className="text-amber-bright">neither side</span> can run away with.
            </h1>
            <p className="mt-6 max-w-xl text-lg leading-relaxed text-cream/85 sm:text-xl">
              Agree the terms. Lock the deposit. The rules decide when money moves, not
              trust. You hold the Saturday without fear. Your customer pays without
              praying.
            </p>
            <div className="mt-9 flex flex-wrap gap-3">
              <a
                href="#create"
                className="rounded-full bg-amber-bright px-7 py-3.5 text-base font-black text-pine-deep shadow-[0_6px_0_#07271e] transition hover:translate-y-0.5 hover:shadow-[0_3px_0_#07271e]"
              >
                Try a booking deposit
              </a>
              <a
                href="#how"
                className="rounded-full border-2 border-cream/40 px-7 py-3.5 text-base font-bold text-cream transition hover:border-cream hover:bg-white/10"
              >
                See how it works
              </a>
            </div>
            <p className="mt-8 flex max-w-xl items-start gap-2.5 text-sm leading-relaxed text-cream/75">
              <span className="mt-1.5 h-2.5 w-2.5 shrink-0 rounded-full bg-amber-bright" aria-hidden />
              <span>
                <strong className="text-cream">Demo mode.</strong> Stellar testnet only, no
                real money moves. Throwaway keys live in this browser so you can play both
                sides. Production gives each side its own wallet.
              </span>
            </p>
          </div>

          {/* Deposit slip, the product */}
          <div className="relative mx-auto w-full max-w-md lg:max-w-none">
            <div className="relative rotate-2 rounded-t-2xl bg-paper text-ink shadow-[0_30px_60px_rgba(0,0,0,0.35)]">
              <div className="p-6 sm:p-8">
                <div className="flex items-start justify-between gap-4">
                  <div>
                    <p className="font-mono text-xs font-bold tracking-[0.25em] text-ink-soft">
                      HOLDAM DEPOSIT SLIP
                    </p>
                    <p className="mt-2 text-2xl font-black leading-tight text-pine">
                      Ammy Small Chops
                    </p>
                    <p className="text-sm text-ink-soft">
                      Small chops for 100 guests, Saturday party
                    </p>
                  </div>
                  <span className="stamp shrink-0 text-lg text-stamp">Locked</span>
                </div>
                <div className="my-6 border-t-2 border-dashed border-pine/20" />
                <dl className="space-y-3 font-mono text-sm">
                  <div className="flex items-baseline justify-between gap-4">
                    <dt className="text-ink-soft">CUSTOMER</dt>
                    <dd className="font-bold">Adaeze</dd>
                  </div>
                  <div className="flex items-baseline justify-between gap-4">
                    <dt className="text-ink-soft">CANCEL BY</dt>
                    <dd className="text-right font-bold">
                      {nowSec ? formatTime(cancelAt) : "5 mins from lock"}
                    </dd>
                  </div>
                  <div className="flex items-baseline justify-between gap-4">
                    <dt className="text-ink-soft">SERVICE</dt>
                    <dd className="text-right font-bold">
                      {nowSec ? formatTime(serviceAt) : "10 mins from lock"}
                    </dd>
                  </div>
                  <div className="flex items-baseline justify-between gap-4">
                    <dt className="text-ink-soft">GRACE ENDS</dt>
                    <dd className="text-right font-bold">
                      {nowSec ? formatTime(graceAt) : "20 mins from lock"}
                    </dd>
                  </div>
                  <div className="flex items-baseline justify-between gap-4">
                    <dt className="text-ink-soft">CODE</dt>
                    <dd className="text-lg font-black tracking-[0.35em] text-pine">••••••</dd>
                  </div>
                </dl>
                <div className="my-6 border-t-2 border-dashed border-pine/20" />
                <div className="flex items-end justify-between gap-4">
                  <div>
                    <p className="font-mono text-xs font-bold tracking-[0.25em] text-ink-soft">
                      DEPOSIT HELD BY RULES
                    </p>
                    <p className="mt-1 text-5xl font-black tracking-tight text-pine">
                      25 <span className="text-xl">test XLM</span>
                    </p>
                  </div>
                  <div className="barcode w-28 shrink-0 opacity-80" aria-hidden />
                </div>
              </div>
              <div className="receipt-edge rotate-180" aria-hidden />
            </div>
            <div className="mt-6 flex flex-wrap gap-2.5 lg:absolute lg:-bottom-8 lg:-left-10 lg:mt-0 lg:max-w-[240px]">
              <span className="rounded-full bg-cream px-4 py-2 text-sm font-black text-pine shadow-lg">
                Customer reclaims early
              </span>
              <span className="rounded-full bg-amber-bright px-4 py-2 text-sm font-black text-pine-deep shadow-lg lg:ml-10">
                Business claims after service
              </span>
              <span className="rounded-full bg-pine-deep px-4 py-2 text-sm font-black text-cream ring-2 ring-cream/40 lg:ml-4">
                Neither side can run
              </span>
            </div>
          </div>
        </div>
      </section>

      {/* Marquee strip */}
      <div className="overflow-hidden bg-amber-bright py-3.5 text-pine-deep" aria-label="Who Holdam is for">
        <div className="marquee-track flex w-max items-center gap-8 pr-8">
          {[0, 1].map((copy) => (
            <div key={copy} className="flex items-center gap-8" aria-hidden={copy === 1}>
              {marqueeItems.map((item) => (
                <span key={`${copy}-${item}`} className="flex items-center gap-8 whitespace-nowrap text-base font-black uppercase tracking-wide">
                  {item}
                  <span aria-hidden className="text-pine">✦</span>
                </span>
              ))}
            </div>
          ))}
        </div>
      </div>

      {/* Problem, two fears */}
      <section className="mx-auto w-full max-w-7xl px-5 py-20 sm:px-8 lg:py-28">
        <h2 className="max-w-3xl text-[clamp(2.2rem,5.5vw,4rem)] font-black leading-[1.02] tracking-tight text-pine">
          Two people. One Saturday. <span className="text-amber-warm">Zero trust.</span>
        </h2>
        <div className="mt-12 grid gap-6 md:grid-cols-2">
          <article className="card-lift rounded-[2rem] bg-white p-8 shadow-sm ring-1 ring-pine/10 sm:p-10">
            <p className="font-mono text-sm font-bold tracking-[0.2em] text-amber-warm">
              THE CUSTOMER FEAR
            </p>
            <p className="mt-5 text-3xl font-black leading-tight text-pine">
              “I paid the deposit. The vendor vanished.”
            </p>
            <p className="mt-4 text-lg leading-relaxed text-ink-soft">
              Money sent to a stranger. Party ruined. Phone switched off. A vanished vendor
              costs the customer the party itself.
            </p>
          </article>
          <article className="card-lift rounded-[2rem] bg-pine p-8 text-cream shadow-sm sm:p-10">
            <p className="font-mono text-sm font-bold tracking-[0.2em] text-amber-bright">
              THE BUSINESS FEAR
            </p>
            <p className="mt-5 text-3xl font-black leading-tight">
              “I held the date. The customer never showed.”
            </p>
            <p className="mt-4 text-lg leading-relaxed text-cream/85">
              A full Saturday blocked on a promise. Other customers turned away. A no-show
              costs the business the whole day.
            </p>
          </article>
        </div>
        <p className="mt-10 text-center text-2xl font-black tracking-tight text-pine sm:text-3xl">
          Screenshots and hope retire here.
        </p>
      </section>

      {/* How it works, poster steps */}
      <section id="how" className="bg-cream-deep/70">
        <div className="mx-auto w-full max-w-7xl px-5 py-20 sm:px-8 lg:py-28">
          <h2 className="text-[clamp(2.2rem,5.5vw,4rem)] font-black leading-[1.02] tracking-tight text-pine">
            Agree. Lock. Serve. <span className="text-amber-warm">Settle.</span>
          </h2>
          <div className="mt-12 grid gap-5 sm:grid-cols-2 lg:grid-cols-4">
            {[
              {
                n: "01",
                title: "Agree the booking",
                body: "Business, service, deposit, deadlines. Both sides see the rules before money moves.",
                cls: "bg-white text-pine ring-1 ring-pine/10",
                num: "text-amber-warm",
                bodyCls: "text-ink-soft",
              },
              {
                n: "02",
                title: "Lock the deposit",
                body: "Customer locks the amount on Stellar. It belongs to nobody until a rule opens.",
                cls: "bg-pine text-cream",
                num: "text-amber-bright",
                bodyCls: "text-cream/85",
              },
              {
                n: "03",
                title: "Serve, then code",
                body: "Business does the work. Customer confirms with a six digit code only they hold.",
                cls: "bg-amber-soft text-pine ring-1 ring-amber-warm/30",
                num: "text-amber-warm",
                bodyCls: "text-ink-soft",
              },
              {
                n: "04",
                title: "Release or reclaim",
                body: "Business claims with the code. Early cancel or no-show, customer reclaims by rule.",
                cls: "bg-white text-pine ring-1 ring-pine/10",
                num: "text-amber-warm",
                bodyCls: "text-ink-soft",
              },
            ].map((stepCard) => (
              <article key={stepCard.n} className={`card-lift rounded-[2rem] p-8 ${stepCard.cls}`}>
                <p className={`text-6xl font-black tracking-tight ${stepCard.num}`}>{stepCard.n}</p>
                <h3 className="mt-6 text-2xl font-black leading-tight">{stepCard.title}</h3>
                <p className={`mt-3 leading-relaxed ${stepCard.bodyCls}`}>{stepCard.body}</p>
              </article>
            ))}
          </div>

          {/* Architecture strip */}
          <div className="mt-10 rounded-[2rem] bg-white p-8 ring-1 ring-pine/10 sm:p-10">
            <div className="grid items-center gap-6 text-center sm:grid-cols-[1fr_auto_1fr_auto_1fr]">
              {[
                { title: "Your browser signs", body: "Keys stay on your device" },
                { title: "Horizon submits", body: "Transaction reaches Stellar" },
                { title: "Stellar enforces", body: "Early claims get rejected" },
              ].map((node, i) => (
                <div key={node.title} className="contents">
                  {i > 0 && (
                    <span key={`arrow-${node.title}`} aria-hidden className="hidden text-3xl font-black text-amber-warm sm:block">
                      →
                    </span>
                  )}
                  <div key={node.title}>
                    <p className="mx-auto flex h-14 w-14 items-center justify-center rounded-2xl bg-pine text-xl font-black text-amber-bright">
                      {i + 1}
                    </p>
                    <p className="mt-3 text-lg font-black text-pine">{node.title}</p>
                    <p className="text-sm text-ink-soft">{node.body}</p>
                  </div>
                </div>
              ))}
            </div>
            <p className="mt-7 text-center font-semibold text-ink-soft">
              No Holdam server holds the deposit or your keys. Built on transparent rules,
              powered by Stellar claimable balances.
            </p>
          </div>
        </div>
      </section>

      {/* Protection rules bento */}
      <section className="mx-auto w-full max-w-7xl px-5 py-20 sm:px-8 lg:py-28">
        <h2 className="max-w-3xl text-[clamp(2.2rem,5.5vw,4rem)] font-black leading-[1.02] tracking-tight text-pine">
          Three paths. <span className="text-amber-warm">No back door.</span>
        </h2>
        <p className="mt-5 max-w-2xl text-lg leading-relaxed text-ink-soft">
          Every deposit ends one of three ways. There is no fourth path where somebody
          quietly takes the money early.
        </p>
        <div className="mt-12 grid gap-5 md:grid-cols-3">
          <article className="card-lift rounded-[2rem] bg-pine p-8 text-cream">
            <span className="stamp text-sm text-amber-bright">Released</span>
            <h3 className="mt-7 text-2xl font-black leading-tight">Booking goes well</h3>
            <p className="mt-3 leading-relaxed text-cream/85">
              Service happens. Customer gives the completion code. Business claims the
              deposit at or after service time.
            </p>
          </article>
          <article className="card-lift rounded-[2rem] bg-white p-8 ring-1 ring-pine/10">
            <span className="stamp text-sm text-pine">Reclaimed</span>
            <h3 className="mt-7 text-2xl font-black leading-tight text-pine">
              Customer cancels early
            </h3>
            <p className="mt-3 leading-relaxed text-ink-soft">
              Before the cancellation deadline, customer reclaims in full. Plans change,
              nobody is punished for saying so early.
            </p>
          </article>
          <article className="card-lift rounded-[2rem] bg-amber-soft p-8 ring-1 ring-amber-warm/30">
            <span className="stamp text-sm text-stamp">Reclaimed after grace</span>
            <h3 className="mt-7 text-2xl font-black leading-tight text-pine">
              Business no-shows
            </h3>
            <p className="mt-3 leading-relaxed text-ink-soft">
              Business never claims. Grace window ends, customer reclaim opens again. A
              vanished vendor does not keep the deposit too.
            </p>
          </article>
          <article className="relative overflow-hidden rounded-[2rem] bg-pine-deep p-8 text-cream md:col-span-3 sm:p-10">
            <div className="dot-grid absolute inset-0" aria-hidden />
            <div className="relative flex flex-wrap items-center justify-between gap-6">
              <div className="max-w-2xl">
                <h3 className="text-2xl font-black leading-tight sm:text-3xl">
                  The locked period is the point.
                </h3>
                <p className="mt-3 text-lg leading-relaxed text-cream/85">
                  Between the cancellation deadline and service time, neither side can take
                  the deposit. That is what makes holding the date safe, for both of you.
                </p>
              </div>
              <span className="stamp text-2xl text-amber-bright">Neither side</span>
            </div>
          </article>
        </div>
      </section>

      {/* Create booking, product panel */}
      <section id="create" className="relative bg-pine text-cream">
        <div className="dot-grid absolute inset-0" aria-hidden />
        <div className="relative mx-auto w-full max-w-7xl px-5 py-20 sm:px-8 lg:py-28">
          <div className="flex flex-wrap items-end justify-between gap-6">
            <h2 className="max-w-2xl text-[clamp(2.2rem,5.5vw,4rem)] font-black leading-[1.02] tracking-tight">
              Lock a test deposit. <span className="text-amber-bright">Watch the rules hold.</span>
            </h2>
            <span className="rounded-full bg-amber-bright px-4 py-1.5 text-sm font-black text-pine-deep">
              Testnet demo, no real money
            </span>
          </div>
          <p className="mt-5 max-w-2xl text-lg leading-relaxed text-cream/85">
            Lagos caterer preset loaded. Change anything, review the slip, then lock it.
            Real bookings would use days and stablecoins. This demo uses minutes and test
            XLM so you can click through.
          </p>

          <div className="mt-12 rounded-[2rem] bg-paper p-6 text-ink shadow-[0_30px_60px_rgba(0,0,0,0.35)] sm:p-10">
            {created ? (
              <div className="mx-auto max-w-2xl space-y-5 text-center">
                <span className="stamp text-xl text-stamp">Locked</span>
                <h3 className="text-3xl font-black tracking-tight text-pine">
                  Deposit locked on Stellar testnet
                </h3>
                <p className="leading-relaxed text-ink-soft">
                  Customer completion code. The customer gives this to the business after
                  the service is done.
                </p>
                <p className="rounded-3xl bg-amber-soft px-6 py-6 text-5xl font-black tracking-[0.2em] text-pine">
                  {created.code}
                </p>
                <p className="break-all text-sm text-ink-soft">
                  Lock transaction{" "}
                  <a
                    className="font-bold text-pine underline"
                    href={explorerTxUrl(created.booking.createTxHash)}
                    target="_blank"
                    rel="noreferrer"
                  >
                    view on Stellar explorer
                  </a>
                </p>
                <div className="flex flex-wrap justify-center gap-3">
                  <Link
                    href={`/booking?d=${encodeBooking(created.booking)}`}
                    className="rounded-full bg-pine px-7 py-3.5 font-black text-amber-soft transition hover:bg-pine-soft"
                  >
                    Open the booking page
                  </Link>
                  <button
                    type="button"
                    onClick={() => {
                      setCreated(null);
                      setStep("idle");
                    }}
                    className="rounded-full border-2 border-pine/25 px-7 py-3.5 font-bold text-pine"
                  >
                    Create another booking
                  </button>
                </div>
              </div>
            ) : (
              <form onSubmit={handleCreate} className="grid gap-10 lg:grid-cols-[1fr_380px]">
                <div className="space-y-5">
                  <div>
                    <label htmlFor="business" className={labelClass}>Business name</label>
                    <input id="business" className={inputClass} value={businessName} onChange={(e) => setBusinessName(e.target.value)} />
                  </div>
                  <div>
                    <label htmlFor="service" className={labelClass}>Service booked</label>
                    <input id="service" className={inputClass} value={service} onChange={(e) => setService(e.target.value)} />
                  </div>
                  <div className="grid grid-cols-1 gap-4 min-[420px]:grid-cols-2">
                    <div>
                      <label htmlFor="customer" className={labelClass}>Customer name</label>
                      <input id="customer" className={inputClass} value={customerName} onChange={(e) => setCustomerName(e.target.value)} />
                    </div>
                    <div>
                      <label htmlFor="amount" className={labelClass}>Booking deposit</label>
                      <input id="amount" className={inputClass} inputMode="decimal" value={amountXlm} onChange={(e) => setAmountXlm(e.target.value)} />
                      <p className="mt-1.5 text-xs font-semibold text-ink-soft">Test XLM, no real value.</p>
                    </div>
                  </div>

                  <fieldset className="space-y-4">
                    <legend className="text-base font-black text-pine">Booking conditions</legend>
                    <p className="text-sm leading-relaxed text-ink-soft">
                      Demo minutes, real dates underneath. Cancel by Wednesday, serve on
                      Saturday, grace ends Monday in a real booking.
                    </p>
                    <div className="grid gap-4 sm:grid-cols-3">
                      <div>
                        <label htmlFor="cancel" className={labelClass}>
                          Cancellation deadline, minutes from now
                        </label>
                        <input id="cancel" type="number" min={1} className={inputClass} value={cancelMinutes} onChange={(e) => setCancelMinutes(Number(e.target.value))} />
                        <p className="mt-1.5 text-xs font-semibold text-ink-soft">
                          Reclaim until {nowSec ? formatTime(cancelAt) : "the deadline set"}.
                        </p>
                      </div>
                      <div>
                        <label htmlFor="service-time" className={labelClass}>
                          Service time, minutes from now
                        </label>
                        <input id="service-time" type="number" min={2} className={inputClass} value={serviceMinutes} onChange={(e) => setServiceMinutes(Number(e.target.value))} />
                        <p className="mt-1.5 text-xs font-semibold text-ink-soft">
                          Claim from {nowSec ? formatTime(serviceAt) : "service time"}, with code.
                        </p>
                      </div>
                      <div>
                        <label htmlFor="grace" className={labelClass}>
                          No-show grace ends, minutes from now
                        </label>
                        <input id="grace" type="number" min={3} className={inputClass} value={graceMinutes} onChange={(e) => setGraceMinutes(Number(e.target.value))} />
                        <p className="mt-1.5 text-xs font-semibold text-ink-soft">
                          No-show reclaim after {nowSec ? formatTime(graceAt) : "grace ends"}.
                        </p>
                      </div>
                    </div>
                  </fieldset>

                  {busy && (
                    <div className="rounded-2xl bg-cream p-4 font-semibold text-pine" role="status">
                      <span className="mr-2 inline-block h-2.5 w-2.5 animate-pulse rounded-full bg-amber-warm" />
                      {stepLabels[step as keyof typeof stepLabels]}
                    </div>
                  )}
                  {error && (
                    <div className="rounded-2xl bg-red-50 p-4 font-semibold text-red-900" role="alert">
                      {error}
                    </div>
                  )}

                  <button
                    type="submit"
                    disabled={busy}
                    className="w-full rounded-full bg-pine px-7 py-4 text-lg font-black text-amber-soft shadow-[0_6px_0_#d97706] transition hover:translate-y-0.5 hover:shadow-[0_3px_0_#d97706] disabled:cursor-not-allowed disabled:opacity-60"
                  >
                    {busy ? "Locking deposit..." : "Lock deposit on Stellar testnet"}
                  </button>
                  <p className="text-xs leading-relaxed text-ink-soft">
                    Demo accounts are generated in your browser, funded by friendbot. Testnet
                    keys stay in localStorage on this device only, never on a server.
                  </p>
                </div>

                {/* Live summary as receipt */}
                <aside className="h-fit lg:sticky lg:top-8" aria-label="Review before you lock">
                  <div className="rotate-1 rounded-t-2xl bg-cream shadow-lg ring-1 ring-pine/10">
                    <div className="p-6">
                      <p className="font-mono text-xs font-bold tracking-[0.25em] text-ink-soft">
                        REVIEW BEFORE YOU LOCK
                      </p>
                      <p className="mt-3 text-xl font-black leading-tight text-pine">
                        {businessName || "The business"}
                      </p>
                      <p className="text-sm text-ink-soft">{service || "The service"}</p>
                      <div className="my-5 border-t-2 border-dashed border-pine/20" />
                      <dl className="space-y-3 font-mono text-[13px]">
                        <div className="flex justify-between gap-3">
                          <dt className="text-ink-soft">CUSTOMER</dt>
                          <dd className="text-right font-bold">{customerName || "Customer"}</dd>
                        </div>
                        <div className="flex justify-between gap-3">
                          <dt className="text-ink-soft">CANCEL BY</dt>
                          <dd className="text-right font-bold">{nowSec ? formatTime(cancelAt) : "Set deadline"}</dd>
                        </div>
                        <div className="flex justify-between gap-3">
                          <dt className="text-ink-soft">SERVICE</dt>
                          <dd className="text-right font-bold">{nowSec ? formatTime(serviceAt) : "Set service"}</dd>
                        </div>
                        <div className="flex justify-between gap-3">
                          <dt className="text-ink-soft">GRACE ENDS</dt>
                          <dd className="text-right font-bold">{nowSec ? formatTime(graceAt) : "Set grace"}</dd>
                        </div>
                      </dl>
                      <div className="my-5 border-t-2 border-dashed border-pine/20" />
                      <p className="text-4xl font-black tracking-tight text-pine">
                        {amountXlm || "0"} <span className="text-base">test XLM</span>
                      </p>
                      <ul className="mt-4 space-y-2 text-sm leading-relaxed text-ink-soft">
                        <li>Early cancel, full reclaim.</li>
                        <li>Locked period, neither side can take it.</li>
                        <li>Service done plus code, business claims.</li>
                        <li>No-show past grace, customer reclaims.</li>
                      </ul>
                      <p className="mt-4 text-xs font-semibold text-ink-soft">
                        Written into Stellar at lock. Cannot be edited after.
                      </p>
                    </div>
                    <div className="receipt-edge rotate-180" aria-hidden />
                  </div>
                </aside>
              </form>
            )}
          </div>
        </div>
      </section>

      {/* Judge path plus reset */}
      <section className="mx-auto grid w-full max-w-7xl gap-6 px-5 py-20 sm:px-8 lg:grid-cols-2 lg:py-24">
        <div className="rounded-[2rem] bg-white p-8 ring-1 ring-pine/10 sm:p-10">
          <h2 className="text-3xl font-black tracking-tight text-pine">
            Judge path, two minutes
          </h2>
          <ol className="mt-7 space-y-5">
            {[
              "Keep the Lagos caterer preset, review the slip, lock the deposit.",
              "Open the booking page. Note the code, status, explorer link.",
              "As Customer, reclaim inside the cancellation window. Refund path proven.",
              "Second booking, short windows. Wait for service time, switch to Business, enter the code, claim. Verify both on chain.",
            ].map((item, i) => (
              <li key={item} className="flex gap-4">
                <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-full bg-pine font-black text-amber-bright">
                  {i + 1}
                </span>
                <p className="leading-relaxed text-ink-soft">{item}</p>
              </li>
            ))}
          </ol>
        </div>

        <div className="rounded-[2rem] bg-cream-deep/70 p-8 sm:p-10">
          <h2 className="text-3xl font-black tracking-tight text-pine">Reset demo</h2>
          <p className="mt-4 leading-relaxed text-ink-soft">
            Clears demo keys, completion codes, booking records from this browser. Warning,
            after reset this app can no longer claim or reclaim deposits created here. The
            deposits still exist on Stellar testnet.
          </p>
          {resetDone ? (
            <p className="mt-6 font-black text-pine" role="status">
              Demo data cleared from this browser.
            </p>
          ) : resetArmed ? (
            <div className="mt-6 flex flex-wrap gap-3">
              <button
                type="button"
                onClick={() => {
                  clearDemoData();
                  setResetDone(true);
                  setResetArmed(false);
                  setCreated(null);
                  setStep("idle");
                }}
                className="rounded-full bg-red-700 px-6 py-3 font-black text-white"
              >
                Yes, clear demo data
              </button>
              <button
                type="button"
                onClick={() => setResetArmed(false)}
                className="rounded-full border-2 border-pine/25 bg-white px-6 py-3 font-bold text-pine"
              >
                Keep my demo data
              </button>
            </div>
          ) : (
            <button
              type="button"
              onClick={() => setResetArmed(true)}
              className="mt-6 rounded-full border-2 border-pine/25 bg-white px-6 py-3 font-bold text-pine"
            >
              Reset demo data
            </button>
          )}
          <p className="mt-8 border-t-2 border-dashed border-pine/20 pt-6 leading-relaxed text-ink-soft">
            Early claim attempts are rejected by the Stellar network itself. Every lock,
            claim, reclaim is a transaction anyone can verify.
          </p>
        </div>
      </section>

      {/* FAQ accordion */}
      <section className="bg-white">
        <div className="mx-auto w-full max-w-4xl px-5 py-20 sm:px-8 lg:py-28">
          <h2 className="text-center text-[clamp(2.2rem,5.5vw,3.6rem)] font-black leading-[1.02] tracking-tight text-pine">
            Questions both sides ask
          </h2>
          <p className="mt-4 text-center text-lg text-ink-soft">
            Straight answers, including the limits.
          </p>
          <div className="mt-12 border-t-2 border-pine/10">
            {faqs.map((faq, i) => {
              const open = openFaq === i;
              return (
                <div key={faq.q} className="border-b-2 border-pine/10">
                  <h3>
                    <button
                      type="button"
                      aria-expanded={open}
                      aria-controls={`faq-panel-${i}`}
                      id={`faq-button-${i}`}
                      onClick={() => setOpenFaq(open ? null : i)}
                      className="flex w-full items-center justify-between gap-6 py-6 text-left"
                    >
                      <span className={`text-lg font-black leading-snug sm:text-xl ${open ? "text-amber-warm" : "text-pine"}`}>
                        {faq.q}
                      </span>
                      <span
                        aria-hidden
                        className={`flex h-10 w-10 shrink-0 items-center justify-center rounded-full text-2xl font-black transition ${
                          open ? "rotate-45 bg-amber-bright text-pine-deep" : "bg-cream-deep text-pine"
                        }`}
                      >
                        +
                      </span>
                    </button>
                  </h3>
                  <div
                    id={`faq-panel-${i}`}
                    role="region"
                    aria-labelledby={`faq-button-${i}`}
                    data-open={open}
                    className="faq-panel"
                  >
                    <div>
                      <p className="max-w-3xl pb-7 text-base leading-relaxed text-ink-soft sm:text-lg">
                        {faq.a}
                      </p>
                    </div>
                  </div>
                </div>
              );
            })}
          </div>
        </div>
      </section>

      {/* Closing CTA, carousel last slide */}
      <section className="relative overflow-hidden bg-amber-bright text-pine-deep">
        <div className="dot-grid-light absolute inset-0" aria-hidden />
        <div className="relative mx-auto w-full max-w-7xl px-5 py-24 text-center sm:px-8 lg:py-32">
          <p className="stamp text-base text-pine-deep">Holdam</p>
          <h2 className="mx-auto mt-8 max-w-4xl text-[clamp(2.8rem,8vw,6rem)] font-black leading-[0.98] tracking-tight">
            Lock the date. Keep the peace.
          </h2>
          <p className="mx-auto mt-6 max-w-xl text-lg font-semibold leading-relaxed">
            One test booking. Two minutes. Rules you can watch hold on chain.
          </p>
          <a
            href="#create"
            className="mt-10 inline-block rounded-full bg-pine px-9 py-4 text-lg font-black text-amber-soft shadow-[0_6px_0_#07271e] transition hover:translate-y-0.5 hover:shadow-[0_3px_0_#07271e]"
          >
            Create a test booking
          </a>
        </div>
      </section>
    </div>
  );
}

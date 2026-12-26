"use client";

import { formatCountdown, formatTime, type Booking } from "@/lib/booking";

interface TimelineProps {
  booking: Pick<Booking, "cancelDeadline" | "serviceTime" | "graceDeadline">;
  nowSec: number;
}

export default function RulesTimeline({ booking, nowSec }: TimelineProps) {
  const steps = [
    {
      title: "Customer can reclaim",
      when: booking.cancelDeadline,
      detail: "Full refund before the cancellation deadline. No begging, no screenshots.",
      state: nowSec < booking.cancelDeadline ? "open" : "done",
    },
    {
      title: "Deposit locked",
      when: booking.serviceTime,
      detail: "After cancellation closes, neither side can take the money until service time.",
      state:
        nowSec >= booking.cancelDeadline && nowSec < booking.serviceTime
          ? "open"
          : nowSec >= booking.serviceTime
            ? "done"
            : "next",
    },
    {
      title: "Business can claim",
      when: booking.serviceTime,
      detail: "At or after service time, with the customer completion code.",
      state:
        nowSec >= booking.serviceTime && nowSec < booking.graceDeadline
          ? "open"
          : nowSec >= booking.graceDeadline
            ? "done"
            : "next",
    },
    {
      title: "Customer safety net",
      when: booking.graceDeadline,
      detail: "If the business no-shows and never claims, the customer reclaims after grace.",
      state: nowSec >= booking.graceDeadline ? "open" : "next",
    },
  ] as const;

  return (
    <ol className="space-y-0">
      {steps.map((step, index) => (
        <li key={step.title} className="relative flex gap-4 pb-6 last:pb-0">
          {index < steps.length - 1 && (
            <span className="absolute left-[13px] top-8 h-[calc(100%-24px)] w-0.5 bg-pine/15" aria-hidden />
          )}
          <span
            className={`relative z-10 mt-0.5 flex h-7 w-7 shrink-0 items-center justify-center rounded-full text-xs font-bold ${
              step.state === "open"
                ? "bg-amber-warm text-white"
                : step.state === "done"
                  ? "bg-pine text-amber-soft"
                  : "bg-cream-deep text-ink-soft"
            }`}
          >
            {index + 1}
          </span>
          <div className="min-w-0">
            <p className="font-semibold text-pine">
              {step.title}
              <span className="ml-2 text-sm font-medium text-ink-soft">
                {formatTime(step.when)} · {formatCountdown(step.when, nowSec)}
              </span>
            </p>
            <p className="mt-0.5 text-sm leading-relaxed text-ink-soft">{step.detail}</p>
          </div>
        </li>
      ))}
    </ol>
  );
}

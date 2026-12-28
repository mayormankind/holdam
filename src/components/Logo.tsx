/**
 * Holdam mark: two cream pillars, the customer and the business, held
 * together by one amber bar. The bar is the deposit, locked in place
 * until the agreed rules open. The pine dot at the centre is the
 * completion code point where both sides meet.
 */
export function HoldamMark({ className = "h-10 w-10" }: { className?: string }) {
  return (
    <svg
      viewBox="0 0 64 64"
      className={className}
      role="img"
      aria-label="Holdam logo"
    >
      <rect width="64" height="64" rx="14" fill="#0e3b2e" />
      <rect x="15" y="13" width="10" height="38" rx="2" fill="#fbf6ec" />
      <rect x="39" y="13" width="10" height="38" rx="2" fill="#fbf6ec" />
      <rect x="10" y="27" width="44" height="10" rx="5" fill="#f5a623" />
      <circle cx="32" cy="32" r="3.4" fill="#0e3b2e" />
    </svg>
  );
}

export function HoldamLogo({
  markClassName = "h-10 w-10",
  textClassName = "text-2xl",
}: {
  markClassName?: string;
  textClassName?: string;
}) {
  return (
    <span className="flex items-center gap-2.5">
      <HoldamMark className={markClassName} />
      <span className={`font-black tracking-tight ${textClassName}`}>
        Holdam<span className="text-amber-bright">.</span>
      </span>
    </span>
  );
}

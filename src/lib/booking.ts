/**
 * Holdam booking model and pure logic.
 *
 * A booking is public data only. It never contains secret keys and never
 * contains the plain completion code, only a SHA-256 hash of that code.
 * Demo secret keys live separately in the creator browser localStorage.
 */

export type BookingFinalStatus = "claimed" | "reclaimed";

export interface Booking {
  id: string;
  businessName: string;
  service: string;
  customerName: string;
  amountXlm: string;
  /** Unix seconds. Customer can reclaim before this time. */
  cancelDeadline: number;
  /** Unix seconds. Merchant can claim at or after this time. */
  serviceTime: number;
  /** Unix seconds. Customer can reclaim again at or after this time. */
  graceDeadline: number;
  customerPublicKey: string;
  merchantPublicKey: string;
  balanceId: string;
  createTxHash: string;
  completionCodeHash: string;
  createdAt: number;
  finalStatus?: BookingFinalStatus;
  finalTxHash?: string;
}

export type BookingPhase =
  | "cancel-window"
  | "locked"
  | "service-window"
  | "grace-window"
  | "claimed"
  | "reclaimed"
  | "settled";

export interface BookingStatus {
  phase: BookingPhase;
  headline: string;
  detail: string;
  canCustomerReclaim: boolean;
  canMerchantClaim: boolean;
}

export function validateWindows(input: {
  amountXlm: string;
  cancelMinutes: number;
  serviceMinutes: number;
  graceMinutes: number;
}): string | null {
  const amount = Number(input.amountXlm);
  if (!Number.isFinite(amount) || amount <= 0) {
    return "Deposit amount must be more than zero.";
  }
  if (amount > 1000) {
    return "For this testnet demo, keep the deposit at 1000 XLM or less.";
  }
  if (!Number.isFinite(input.cancelMinutes) || input.cancelMinutes < 1) {
    return "Cancellation deadline must be at least 1 minute from now.";
  }
  if (input.serviceMinutes <= input.cancelMinutes) {
    return "Service time must come after the cancellation deadline.";
  }
  if (input.graceMinutes <= input.serviceMinutes) {
    return "Grace end must come after the service time.";
  }
  return null;
}

/**
 * Derive what the rules allow right now.
 *
 * On-chain truth is the claimable balance predicate. This function mirrors
 * that predicate so the UI can enable the right buttons. Ledger close time
 * decides the exact boundary on chain, so a claim in the first few seconds
 * of a window can still return op_cannot_claim. The UI treats that as a
 * friendly not yet state.
 */
export function deriveStatus(
  booking: Pick<Booking, "cancelDeadline" | "serviceTime" | "graceDeadline" | "finalStatus">,
  nowSec: number,
  balanceExists: boolean | null = null,
): BookingStatus {
  if (booking.finalStatus === "claimed") {
    return {
      phase: "claimed",
      headline: "Deposit claimed by the business",
      detail: "The service window opened, the completion code matched, and the business took the deposit.",
      canCustomerReclaim: false,
      canMerchantClaim: false,
    };
  }
  if (booking.finalStatus === "reclaimed") {
    return {
      phase: "reclaimed",
      headline: "Deposit returned to the customer",
      detail: "The customer reclaimed the deposit under the rules both sides agreed to.",
      canCustomerReclaim: false,
      canMerchantClaim: false,
    };
  }
  if (balanceExists === false) {
    return {
      phase: "settled",
      headline: "Deposit already settled on Stellar",
      detail: "The claimable balance no longer exists, so one side has already claimed it.",
      canCustomerReclaim: false,
      canMerchantClaim: false,
    };
  }
  if (nowSec < booking.cancelDeadline) {
    return {
      phase: "cancel-window",
      headline: "Deposit locked. Cancellation window open",
      detail: "The customer can still reclaim in full. The business cannot touch the deposit yet.",
      canCustomerReclaim: true,
      canMerchantClaim: false,
    };
  }
  if (nowSec < booking.serviceTime) {
    return {
      phase: "locked",
      headline: "Deposit locked for the booking",
      detail: "Cancellation has closed and service has not started. Neither side can take the deposit.",
      canCustomerReclaim: false,
      canMerchantClaim: false,
    };
  }
  if (nowSec < booking.graceDeadline) {
    return {
      phase: "service-window",
      headline: "Service time reached",
      detail: "The business can claim with the customer completion code. The customer reclaim opens again after the grace window.",
      canCustomerReclaim: false,
      canMerchantClaim: true,
    };
  }
  return {
    phase: "grace-window",
    headline: "Grace window ended",
    detail: "If the business did the work it should claim now with the completion code. If it no-showed, the customer can reclaim.",
    canCustomerReclaim: true,
    canMerchantClaim: true,
  };
}

/** Six digit completion code the customer gives the business after service. */
export function generateCompletionCode(): string {
  const values = new Uint32Array(1);
  globalThis.crypto.getRandomValues(values);
  return String(100000 + (values[0] % 900000));
}

export async function hashCompletionCode(code: string): Promise<string> {
  const bytes = new TextEncoder().encode(code.trim());
  const digest = await globalThis.crypto.subtle.digest("SHA-256", bytes);
  return Array.from(new Uint8Array(digest))
    .map((b) => b.toString(16).padStart(2, "0"))
    .join("");
}

export async function completionCodeMatches(code: string, expectedHash: string): Promise<boolean> {
  if (!code.trim()) return false;
  const actual = await hashCompletionCode(code);
  return actual === expectedHash;
}

/** Encode public booking data for a shareable link. No secrets inside. */
export function encodeBooking(booking: Booking): string {
  const json = JSON.stringify(booking);
  const base64 = btoa(unescape(encodeURIComponent(json)));
  return base64.replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
}

export function decodeBooking(encoded: string): Booking | null {
  try {
    const base64 = encoded.replace(/-/g, "+").replace(/_/g, "/");
    const padded = base64 + "=".repeat((4 - (base64.length % 4)) % 4);
    const json = decodeURIComponent(escape(atob(padded)));
    const parsed = JSON.parse(json) as Booking;
    if (!parsed.id || !parsed.balanceId || !parsed.createTxHash) return null;
    return parsed;
  } catch {
    return null;
  }
}

export function formatCountdown(targetSec: number, nowSec: number): string {
  const diff = targetSec - nowSec;
  if (diff <= 0) return "reached";
  const days = Math.floor(diff / 86400);
  const hours = Math.floor((diff % 86400) / 3600);
  const minutes = Math.floor((diff % 3600) / 60);
  const seconds = diff % 60;
  if (days > 0) return `${days}d ${hours}h`;
  if (hours > 0) return `${hours}h ${minutes}m`;
  if (minutes > 0) return `${minutes}m ${seconds}s`;
  return `${seconds}s`;
}

export function formatTime(unixSec: number): string {
  return new Date(unixSec * 1000).toLocaleString(undefined, {
    weekday: "short",
    day: "numeric",
    month: "short",
    hour: "numeric",
    minute: "2-digit",
  });
}

export function shortKey(publicKey: string): string {
  if (publicKey.length <= 12) return publicKey;
  return `${publicKey.slice(0, 6)}...${publicKey.slice(-6)}`;
}

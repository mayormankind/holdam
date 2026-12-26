/**
 * Browser storage for the Holdam demo.
 *
 * Demo secret keys and the plain completion code live only in the creator
 * browser localStorage. They are throwaway testnet keys with no real value.
 * They are never sent to a server. The shareable booking link carries
 * public booking data only.
 */

import type { Booking } from "./booking";

export interface DemoKeys {
  customerSecret: string;
  merchantSecret: string;
}

const keysKey = (bookingId: string) => `holdam:keys:${bookingId}`;
const codeKey = (bookingId: string) => `holdam:code:${bookingId}`;
const bookingKey = (bookingId: string) => `holdam:booking:${bookingId}`;
const LAST_BOOKING = "holdam:last-booking";

export function saveDemoKeys(bookingId: string, keys: DemoKeys): void {
  localStorage.setItem(keysKey(bookingId), JSON.stringify(keys));
}

export function loadDemoKeys(bookingId: string): DemoKeys | null {
  try {
    const raw = localStorage.getItem(keysKey(bookingId));
    return raw ? (JSON.parse(raw) as DemoKeys) : null;
  } catch {
    return null;
  }
}

export function saveCompletionCode(bookingId: string, code: string): void {
  localStorage.setItem(codeKey(bookingId), code);
}

export function loadCompletionCode(bookingId: string): string | null {
  return localStorage.getItem(codeKey(bookingId));
}

export function saveBooking(booking: Booking): void {
  localStorage.setItem(bookingKey(booking.id), JSON.stringify(booking));
  localStorage.setItem(LAST_BOOKING, booking.id);
}

export function loadBooking(bookingId: string): Booking | null {
  try {
    const raw = localStorage.getItem(bookingKey(bookingId));
    return raw ? (JSON.parse(raw) as Booking) : null;
  } catch {
    return null;
  }
}

export function loadLastBooking(): Booking | null {
  const id = localStorage.getItem(LAST_BOOKING);
  return id ? loadBooking(id) : null;
}

/**
 * Reset demo. Removes every Holdam key, code, and booking record from this
 * browser. After this, testnet deposits created here can no longer be
 * claimed or reclaimed from this app, because the demo keys are gone.
 */
export function clearDemoData(): number {
  const doomed: string[] = [];
  for (let i = 0; i < localStorage.length; i += 1) {
    const key = localStorage.key(i);
    if (key && key.startsWith("holdam:")) doomed.push(key);
  }
  doomed.forEach((key) => localStorage.removeItem(key));
  return doomed.length;
}

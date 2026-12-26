import { describe, expect, it } from "vitest";
import {
  completionCodeMatches,
  decodeBooking,
  deriveStatus,
  encodeBooking,
  generateCompletionCode,
  hashCompletionCode,
  validateWindows,
  type Booking,
} from "./booking";

const windows = { cancelDeadline: 1000, serviceTime: 2000, graceDeadline: 3000 };

describe("validateWindows", () => {
  it("accepts cancel before service before grace", () => {
    expect(
      validateWindows({ amountXlm: "25", cancelMinutes: 5, serviceMinutes: 10, graceMinutes: 20 }),
    ).toBeNull();
  });

  it("rejects service before cancellation closes", () => {
    expect(
      validateWindows({ amountXlm: "25", cancelMinutes: 10, serviceMinutes: 5, graceMinutes: 20 }),
    ).toMatch(/Service time/);
  });

  it("rejects grace ending before service", () => {
    expect(
      validateWindows({ amountXlm: "25", cancelMinutes: 5, serviceMinutes: 20, graceMinutes: 10 }),
    ).toMatch(/Grace end/);
  });

  it("rejects zero and oversized demo deposits", () => {
    expect(
      validateWindows({ amountXlm: "0", cancelMinutes: 5, serviceMinutes: 10, graceMinutes: 20 }),
    ).toMatch(/more than zero/);
    expect(
      validateWindows({ amountXlm: "5000", cancelMinutes: 5, serviceMinutes: 10, graceMinutes: 20 }),
    ).toMatch(/1000 XLM/);
  });
});

describe("deriveStatus", () => {
  it("opens customer reclaim in the cancel window only", () => {
    const status = deriveStatus(windows, 500);
    expect(status.phase).toBe("cancel-window");
    expect(status.canCustomerReclaim).toBe(true);
    expect(status.canMerchantClaim).toBe(false);
  });

  it("locks both sides between cancellation and service", () => {
    const status = deriveStatus(windows, 1500);
    expect(status.phase).toBe("locked");
    expect(status.canCustomerReclaim).toBe(false);
    expect(status.canMerchantClaim).toBe(false);
  });

  it("opens merchant claim at service time, customer still locked", () => {
    const status = deriveStatus(windows, 2000);
    expect(status.phase).toBe("service-window");
    expect(status.canMerchantClaim).toBe(true);
    expect(status.canCustomerReclaim).toBe(false);
  });

  it("opens customer safety net after grace", () => {
    const status = deriveStatus(windows, 3000);
    expect(status.phase).toBe("grace-window");
    expect(status.canCustomerReclaim).toBe(true);
    expect(status.canMerchantClaim).toBe(true);
  });

  it("final status wins over the clock", () => {
    expect(deriveStatus({ ...windows, finalStatus: "claimed" }, 500).phase).toBe("claimed");
    expect(deriveStatus({ ...windows, finalStatus: "reclaimed" }, 2500).phase).toBe("reclaimed");
  });

  it("missing balance means settled, even mid window", () => {
    const status = deriveStatus(windows, 500, false);
    expect(status.phase).toBe("settled");
    expect(status.canCustomerReclaim).toBe(false);
  });
});

describe("completion code", () => {
  it("generates six digits", () => {
    expect(generateCompletionCode()).toMatch(/^\d{6}$/);
  });

  it("hash check accepts the right code and rejects others", async () => {
    const hash = await hashCompletionCode("123456");
    expect(hash).toHaveLength(64);
    expect(await completionCodeMatches("123456", hash)).toBe(true);
    expect(await completionCodeMatches("654321", hash)).toBe(false);
    expect(await completionCodeMatches("", hash)).toBe(false);
  });
});

describe("booking link encoding", () => {
  it("round trips public booking data with no secrets", () => {
    const booking: Booking = {
      id: "test-id",
      businessName: "Ammy Small Chops, Lagos",
      service: "Small chops for 100 guests",
      customerName: "Adaeze",
      amountXlm: "25",
      ...windows,
      customerPublicKey: "G".padEnd(56, "A"),
      merchantPublicKey: "G".padEnd(56, "B"),
      balanceId: "0000abc",
      createTxHash: "deadbeef",
      completionCodeHash: "abc123",
      createdAt: 900,
    };
    const encoded = encodeBooking(booking);
    expect(encoded).not.toContain("secret");
    expect(decodeBooking(encoded)).toEqual(booking);
    expect(decodeBooking("not-a-booking")).toBeNull();
  });
});

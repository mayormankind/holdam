import { describe, expect, it } from "vitest";
import * as StellarSdk from "@stellar/stellar-sdk";
import { buildClaimants, friendlyError, isCannotClaim } from "./stellar";

const windows = { cancelDeadline: 1000, serviceTime: 2000, graceDeadline: 3000 };

describe("buildClaimants", () => {
  it("builds merchant first, customer second, with distinct predicates", () => {
    const customer = StellarSdk.Keypair.random();
    const merchant = StellarSdk.Keypair.random();
    const claimants = buildClaimants(customer.publicKey(), merchant.publicKey(), windows);

    expect(claimants).toHaveLength(2);
    expect(claimants[0].destination).toBe(merchant.publicKey());
    expect(claimants[1].destination).toBe(customer.publicKey());

    const merchantPredicate = claimants[0].predicate.toXDR("base64");
    const customerPredicate = claimants[1].predicate.toXDR("base64");
    expect(merchantPredicate.length).toBeGreaterThan(0);
    expect(customerPredicate.length).toBeGreaterThan(0);
    expect(merchantPredicate).not.toBe(customerPredicate);
  });

  it("changing the service time changes the merchant predicate", () => {
    const customer = StellarSdk.Keypair.random();
    const merchant = StellarSdk.Keypair.random();
    const a = buildClaimants(customer.publicKey(), merchant.publicKey(), windows);
    const b = buildClaimants(customer.publicKey(), merchant.publicKey(), {
      ...windows,
      serviceTime: 9999,
    });
    expect(a[0].predicate.toXDR("base64")).not.toBe(b[0].predicate.toXDR("base64"));
  });
});

describe("friendlyError", () => {
  const cannotClaim = {
    response: {
      data: {
        extras: {
          result_codes: { transaction: "tx_failed", operations: ["op_cannot_claim"] },
        },
      },
    },
  };

  it("maps op_cannot_claim to a friendly not yet message", () => {
    expect(isCannotClaim(cannotClaim)).toBe(true);
    expect(friendlyError(cannotClaim)).toMatch(/Not yet/);
  });

  it("maps network failures to plain words", () => {
    expect(friendlyError(new Error("fetch failed"))).toMatch(/Network hiccup/);
  });
});

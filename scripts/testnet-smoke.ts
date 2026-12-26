/**
 * Holdam testnet smoke run.
 *
 * Uses the app lib code in src/lib/stellar.ts to lock a real deposit on
 * Stellar testnet and reclaim it inside the cancellation window.
 * Throwaway keypairs, friendbot funding, no secrets printed or saved.
 *
 * Run: npm run smoke:testnet
 */

import {
  claimDeposit,
  claimableBalanceExists,
  createDeposit,
  explorerTxUrl,
  fundWithFriendbot,
  generateDemoKeypair,
} from "../src/lib/stellar";

async function main() {
  const customer = generateDemoKeypair();
  const merchant = generateDemoKeypair();
  console.log("Customer:", customer.publicKey());
  console.log("Merchant:", merchant.publicKey());

  console.log("Funding both accounts via friendbot...");
  await Promise.all([
    fundWithFriendbot(customer.publicKey()),
    fundWithFriendbot(merchant.publicKey()),
  ]);

  const nowSec = Math.floor(Date.now() / 1000);
  const windows = {
    cancelDeadline: nowSec + 10 * 60,
    serviceTime: nowSec + 20 * 60,
    graceDeadline: nowSec + 40 * 60,
  };

  console.log("Locking 25 test XLM deposit through app lib...");
  const deposit = await createDeposit({
    customer,
    merchantPublicKey: merchant.publicKey(),
    amountXlm: "25",
    windows,
    onPending: (attempt) => console.log(`  submit pending, retry ${attempt} of same transaction`),
  });
  console.log("  Create tx:", deposit.txHash, explorerTxUrl(deposit.txHash));
  console.log("  Balance ID:", deposit.balanceId);
  console.log("  Balance exists on Horizon:", await claimableBalanceExists(deposit.balanceId));

  console.log("Customer reclaiming inside the cancellation window...");
  const reclaim = await claimDeposit({
    claimant: customer,
    balanceId: deposit.balanceId,
    onPending: (attempt) => console.log(`  submit pending, retry ${attempt} of same transaction`),
  });
  console.log("  Reclaim tx:", reclaim.txHash, explorerTxUrl(reclaim.txHash));
  console.log("  Balance exists after reclaim:", await claimableBalanceExists(deposit.balanceId));
  console.log("SMOKE PASSED");
}

main().catch((err) => {
  console.error("SMOKE FAILED:", err instanceof Error ? err.message : err);
  process.exit(1);
});

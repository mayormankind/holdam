/**
 * Holdam Stellar layer. Testnet only.
 *
 * The deposit is a Stellar claimable balance. The network itself enforces
 * the time rules through claimant predicates, proven in the Holdam spike
 * on 26 Dec 2026 with real testnet transactions:
 *
 * Merchant claimant: NOT(BEFORE_ABSOLUTE_TIME(serviceTime))
 * Customer claimant: OR(BEFORE_ABSOLUTE_TIME(cancelDeadline),
 *                       NOT(BEFORE_ABSOLUTE_TIME(graceDeadline)))
 *
 * Signing happens in the browser with throwaway demo keypairs. Secrets are
 * never sent to a server and never logged.
 */

import * as StellarSdk from "@stellar/stellar-sdk";

export const HORIZON_URL = "https://horizon-testnet.stellar.org";
export const FRIENDBOT_URL = "https://friendbot.stellar.org";
export const NETWORK_PASSPHRASE = StellarSdk.Networks.TESTNET;

export const explorerTxUrl = (hash: string) =>
  `https://stellar.expert/explorer/testnet/tx/${hash}`;

export const explorerAccountUrl = (publicKey: string) =>
  `https://stellar.expert/explorer/testnet/account/${publicKey}`;

const sleep = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms));

export function getServer(): StellarSdk.Horizon.Server {
  return new StellarSdk.Horizon.Server(HORIZON_URL);
}

export interface DepositWindows {
  cancelDeadline: number;
  serviceTime: number;
  graceDeadline: number;
}

/**
 * Build the two claimants that encode the Holdam rules on chain.
 * Predicate timestamps are Unix seconds, passed to the SDK as strings.
 */
export function buildClaimants(
  customerPublicKey: string,
  merchantPublicKey: string,
  windows: DepositWindows,
): StellarSdk.Claimant[] {
  const merchantPredicate = StellarSdk.Claimant.predicateNot(
    StellarSdk.Claimant.predicateBeforeAbsoluteTime(String(windows.serviceTime)),
  );
  const customerPredicate = StellarSdk.Claimant.predicateOr(
    StellarSdk.Claimant.predicateBeforeAbsoluteTime(String(windows.cancelDeadline)),
    StellarSdk.Claimant.predicateNot(
      StellarSdk.Claimant.predicateBeforeAbsoluteTime(String(windows.graceDeadline)),
    ),
  );
  return [
    new StellarSdk.Claimant(merchantPublicKey, merchantPredicate),
    new StellarSdk.Claimant(customerPublicKey, customerPredicate),
  ];
}

export function generateDemoKeypair(): StellarSdk.Keypair {
  return StellarSdk.Keypair.random();
}

export async function fundWithFriendbot(publicKey: string): Promise<string | null> {
  const res = await fetch(`${FRIENDBOT_URL}/?addr=${encodeURIComponent(publicKey)}`);
  const body = (await res.json().catch(() => ({}))) as { hash?: string };
  if (!res.ok) {
    throw new Error(`Friendbot funding failed with HTTP ${res.status}. Try again in a moment.`);
  }
  return body.hash ?? null;
}

interface HorizonErrorShape {
  response?: {
    data?: {
      extras?: {
        result_codes?: { transaction?: string; operations?: string[] };
      };
    };
  };
  message?: string;
}

export function resultCodes(err: unknown): { transaction?: string; operations?: string[] } | null {
  const shape = err as HorizonErrorShape;
  return shape?.response?.data?.extras?.result_codes ?? null;
}

export function isCannotClaim(err: unknown): boolean {
  const codes = resultCodes(err);
  return Boolean(codes?.operations?.includes("op_cannot_claim"));
}

/** Turn Horizon errors into plain words for the UI. */
export function friendlyError(err: unknown): string {
  if (isCannotClaim(err)) {
    return "Not yet. The Stellar network says this claim window has not opened. Wait a few seconds and try again.";
  }
  const codes = resultCodes(err);
  if (codes) {
    return `Stellar rejected the transaction (${codes.transaction ?? "tx_failed"}${codes.operations ? `: ${codes.operations.join(", ")}` : ""}). Nothing was moved.`;
  }
  const message = err instanceof Error ? err.message : String(err);
  if (/network|fetch|timeout/i.test(message)) {
    return "Network hiccup talking to Stellar testnet. Your deposit rules are unchanged. Try again.";
  }
  return message;
}

/**
 * Submit a signed transaction, retrying the SAME transaction on transient
 * network failure. Resubmitting the same signed transaction is idempotent,
 * it can never create a second deposit. A transaction the network rejected
 * with result codes is never retried.
 */
export async function submitWithRetry(
  server: StellarSdk.Horizon.Server,
  tx: StellarSdk.Transaction,
  onPending?: (attempt: number) => void,
  attempts = 4,
): Promise<{ hash: string; ledger: number }> {
  let lastErr: unknown;
  for (let attempt = 1; attempt <= attempts; attempt++) {
    try {
      const result = await server.submitTransaction(tx);
      return { hash: result.hash, ledger: result.ledger };
    } catch (err) {
      lastErr = err;
      if (resultCodes(err) || attempt === attempts) throw err;
      onPending?.(attempt);
      await sleep(1500 * attempt);
    }
  }
  throw lastErr;
}

async function loadAccountWithRetry(
  server: StellarSdk.Horizon.Server,
  publicKey: string,
): Promise<Awaited<ReturnType<StellarSdk.Horizon.Server["loadAccount"]>>> {
  let lastErr: unknown;
  for (let attempt = 1; attempt <= 4; attempt++) {
    try {
      return await server.loadAccount(publicKey);
    } catch (err) {
      lastErr = err;
      if (attempt === 4) throw err;
      await sleep(1200 * attempt);
    }
  }
  throw lastErr;
}

export interface CreateDepositResult {
  balanceId: string;
  txHash: string;
  ledger: number;
}

/**
 * Customer locks the deposit in a claimable balance.
 * The balance ID is predicted before submission, so the booking can be
 * saved even while the network confirms.
 */
export async function createDeposit(input: {
  customer: StellarSdk.Keypair;
  merchantPublicKey: string;
  amountXlm: string;
  windows: DepositWindows;
  onPending?: (attempt: number) => void;
}): Promise<CreateDepositResult> {
  const server = getServer();
  const account = await loadAccountWithRetry(server, input.customer.publicKey());
  const tx = new StellarSdk.TransactionBuilder(account, {
    fee: StellarSdk.BASE_FEE,
    networkPassphrase: NETWORK_PASSPHRASE,
  })
    .addOperation(
      StellarSdk.Operation.createClaimableBalance({
        asset: StellarSdk.Asset.native(),
        amount: String(input.amountXlm),
        claimants: buildClaimants(
          input.customer.publicKey(),
          input.merchantPublicKey,
          input.windows,
        ),
      }),
    )
    .setTimeout(180)
    .build();

  const balanceId = tx.getClaimableBalanceId(0);
  tx.sign(input.customer);
  const result = await submitWithRetry(server, tx, input.onPending);
  return { balanceId, txHash: result.hash, ledger: result.ledger };
}

/** Merchant claim or customer reclaim. Same operation, different signer. */
export async function claimDeposit(input: {
  claimant: StellarSdk.Keypair;
  balanceId: string;
  onPending?: (attempt: number) => void;
}): Promise<{ txHash: string; ledger: number }> {
  const server = getServer();
  const account = await loadAccountWithRetry(server, input.claimant.publicKey());
  const tx = new StellarSdk.TransactionBuilder(account, {
    fee: StellarSdk.BASE_FEE,
    networkPassphrase: NETWORK_PASSPHRASE,
  })
    .addOperation(StellarSdk.Operation.claimClaimableBalance({ balanceId: input.balanceId }))
    .setTimeout(180)
    .build();
  tx.sign(input.claimant);
  const result = await submitWithRetry(server, tx, input.onPending);
  return { txHash: result.hash, ledger: result.ledger };
}

/**
 * Check whether the claimable balance still exists on Horizon.
 * Returns true if it exists, false if it has been claimed, null if the
 * check itself failed and the UI should keep its local view.
 */
export async function claimableBalanceExists(balanceId: string): Promise<boolean | null> {
  for (let attempt = 1; attempt <= 3; attempt++) {
    try {
      const res = await fetch(`${HORIZON_URL}/claimable_balances/${encodeURIComponent(balanceId)}`);
      if (res.status === 404) return false;
      if (res.ok) return true;
    } catch {
      // Horizon can be flaky. Retry, then report unknown rather than settled.
    }
    if (attempt < 3) await sleep(1000 * attempt);
  }
  return null;
}

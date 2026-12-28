# Holdam

![Holdam logo](public/logo.svg)

Booking deposits neither side can run away with.

Agree the terms. Lock the deposit. The agreed rules, not trust, decide when the money is released or returned. The customer can reclaim before the cancellation deadline. The business can claim at or after service time with a customer completion code. If the business no-shows, the customer can reclaim after the grace window. Powered by Stellar claimable balances, where early claims are rejected by the network itself.

Built for Stellar Hacks: Full Orbit. Live on Stellar testnet. No real money moves in this demo.

## Who it is for

Small service businesses that hold dates on promises, and the customers who pay them deposits on hope. Caterers, car rentals, salons, event halls, photographers, makeup artists. In Nigeria this trust problem is daily bread. A no-show costs the business a full Saturday. A vanished vendor costs the customer the party itself.

Today that trust is screenshots and hope. Holdam replaces it with rules both sides can see before money moves.

## How it works

1. The customer locks the deposit. It sits in a Stellar claimable balance. It belongs to nobody until a rule opens.
2. Time guards both sides. The customer can reclaim before the cancellation deadline. The business cannot claim before service time. The Stellar network rejects early claims with `op_cannot_claim`.
3. The completion code confirms the work. After service, the customer gives the business a six digit code and the business claims. If the business never claims, the customer reclaims after the grace window.

## How Stellar enforces the rules

The deposit is a native Stellar claimable balance, no Soroban contract and no Rust. Two claimants encode the full rule set as time predicates:

- Merchant claimant: `NOT(BEFORE_ABSOLUTE_TIME(serviceTime))`, so the business can claim only at or after the service time.
- Customer claimant: `OR(BEFORE_ABSOLUTE_TIME(cancelDeadline), NOT(BEFORE_ABSOLUTE_TIME(graceDeadline)))`, so the customer can reclaim before the cancellation deadline, or after the grace window if the business no-shows.

Between the cancellation deadline and the service time, neither side can take the deposit. That locked middle is the point. It is what makes holding a date safe for both sides.

This design was proven on testnet before the app was built, including a negative test where an early merchant claim was rejected on chain. The same predicate code runs in `src/lib/stellar.ts`.

Submission safety matters with money. Horizon submit can be flaky, so the app builds and signs once, predicts the balance ID with `tx.getClaimableBalanceId(0)`, then retries the same signed transaction on network failure. Resubmitting the same transaction is idempotent. It can never lock a second deposit.


## Booking state machine

Draft, then locked on Stellar. From there the clock and the completion code decide.

- Cancellation window, before the cancellation deadline. Customer can reclaim in full. Business cannot claim.
- Locked period, from cancellation deadline to service time. Neither side can take the deposit. That locked middle protects the date.
- Service window, from service time to grace end. Business can claim with the customer completion code. Customer reclaim is closed.
- Grace window, after grace end. If the business never claimed, customer reclaim opens again.
- Released. Business claimed with the code. Final transaction is public proof.
- Reclaimed. Customer took the deposit back on a rule path, early cancellation or no-show grace.

Refresh changes nothing. Deadlines are fixed Unix times in the booking link, the countdown is only a display, and status is recomputed from the current time plus Horizon balance checks. In a different browser the rules and proof load from the link, but claim and reclaim stay disabled because demo keys live in the creator browser. Production wallets fix that, each party carries its own key.

## Product logic answers, plainly

- Customer refuses the completion code after service. Known MVP limit. Holdam v1 covers completion and no-show protection, not dispute arbitration. The business claim in this app stays gated by the code, and customer reclaim opens after grace. V2 needs a confirmation deadline, evidence, and a dispute or auto-release design. This repo does not claim dispute handling exists.
- Customer cancels after the deadline. No reclaim in the locked period. Business cannot claim before service time either. The deposit waits for the service window, then code claim or grace reclaim.
- Business cancels after the deadline. No separate on-chain cancel path in this MVP. If the service does not happen and the business never claims, customer protection is the grace reclaim.
- Poor quality service. Out of MVP scope. Completion is not satisfactory completion. Quality disputes need humans and evidence in v2.
- Booking details change. Locked rules cannot be edited. Before the cancellation deadline, reclaim and create a fresh booking. After it, both sides live with the agreed rules.
- Private keys. Demo keys in localStorage are testnet only and disposable. localStorage is readable by JavaScript on the same origin, so an XSS flaw could expose them. That is acceptable only because they hold test funds. Never carry this custody into production. Production each party signs with its own wallet.
- Claimable balance recovery. App validation always leaves a claimant path. Customer before cancellation and after grace, merchant after service. No configuration in this app locks a deposit forever.
- Reset demo. The home page reset clears demo keys, codes, and booking records from the browser after a confirm step. After reset, this app can no longer claim or reclaim deposits created in that browser.

## Honest demo limits

Read this before judging what is real.

- Testnet only. Deposits are test XLM from friendbot, with no real value. Nothing here touches mainnet.
- Demo accounts, not wallets. The browser generates throwaway customer and merchant keypairs, funds them via friendbot, and signs locally. Secret keys stay in the creator browser localStorage. They are never sent to a server and never logged. They hold test funds only, so treat them as disposable.
- One browser plays both sides. The role switcher exists so a judge can test customer reclaim and business claim in one sitting. In production each side signs with its own wallet, for example Freighter, and neither side ever holds the other side key.
- Completion code is an app level gate. Only its SHA-256 hash travels in the booking link. The code stops a business claiming before the customer confirms the work, inside this app. The on-chain enforcement is the time predicate. A production version would bind release to both signatures or a Soroban escrow if code gated release must hold against a hostile merchant key holder.
- Minutes, not days. Demo windows default to cancel in 5 minutes, service in 10 minutes, grace ends in 20 minutes, so judges can click through. Real bookings would use days.
- XLM, not stablecoins. Native XLM needs no trustlines, which keeps the demo one click. Real deposits would be USDC or another stable asset, with trustline setup handled in onboarding.
- No database and no accounts system. Public booking data travels in the shareable link. Anyone with the link can view the rules and proof. Only the browser holding the demo keys can act.
- No dispute arbitration. Holdam handles time rules and completion confirmation. A genuine dispute about quality still needs humans, and v2 would add an arbiter path.

## How to run

One command after install:

```bash
npm install
npm run dev
```

Then open http://localhost:3000, create a booking deposit, and open the booking page. No environment variables are required. The app talks directly to Stellar testnet Horizon and friendbot from the browser.

Other commands:

```bash
npm test               # unit tests, predicate builder, status logic, code hash
npm run typecheck      # TypeScript check
npm run lint           # ESLint
npm run build          # production build
npm run smoke:testnet  # real testnet deposit and reclaim through the app lib
```

## Architecture

- Next.js App Router, TypeScript, Tailwind CSS. No backend, no database.
- `src/lib/stellar.ts` holds the Stellar layer. Predicate builder, friendbot funding, deposit creation, claim and reclaim, retry-safe submission, friendly Horizon errors, balance existence checks.
- `src/lib/booking.ts` holds the booking model and pure logic. Status derivation mirrors the on-chain predicate, window validation, completion code generation and hashing, booking link encoding.
- `src/lib/storage.ts` holds browser storage. Demo keys and the plain completion code stay in localStorage. The shareable link carries public booking data only.
- `src/app/page.tsx` is the home page and create flow, with progress states for account generation, funding, locking, and pending confirmation.
- `src/app/booking/page.tsx` is the booking page. Status, countdowns, rules timeline, explorer proof, role switcher, reclaim and claim actions, Horizon balance polling.
- Unit tests sit beside the lib code and run with Vitest.

## Future v2

- USDC deposits with guided trustline setup, so amounts read like money customers already understand.
- Freighter and other wallet signing, so each side holds only its own key.
- Real business pages with booking links a caterer can send on WhatsApp.
- Soroban escrow option where completion code release must be enforced on chain, plus a dispute arbiter path.
- Notifications before cancellation, service, and grace deadlines.
- Mainnet launch with clear consumer protection copy and local payment on-ramps.

## Licence

MIT. See [LICENSE](LICENSE).

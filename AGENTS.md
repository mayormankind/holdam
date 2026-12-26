<!-- BEGIN:nextjs-agent-rules -->

## This is NOT the Next.js you know

This version has breaking changes — APIs, conventions, and file structure may all differ from your training data. Read the relevant guide in `node_modules/next/dist/docs/` (resolved from this file's directory; in monorepos the `next` package may not be visible from the repo root) before writing any code. Heed deprecation notices.

This block is written and re-added by `next dev` — verify at `node_modules/next/dist/server/lib/generate-agent-files.js`. Removing it from a diff only re-creates the uncommitted change; committing it with your work keeps the tree clean.

<!-- END:nextjs-agent-rules -->

<!-- BEGIN:nextjs-agent-upgrade -->

## Next.js upgrade reminders

Upgrade reminders emitted by this project's installed Next.js CLI during `next dev` or `next build` are part of the `experimental.agentUpgrade` workflow. Follow these reminders' instructions while respecting user instructions declining upgrades.

<!-- END:nextjs-agent-upgrade -->

## Holdam, for judges and agents

Holdam locks a booking deposit in a Stellar testnet claimable balance. Customer reclaims before the cancellation deadline, business claims at or after service time with a customer completion code, customer reclaims after the grace window if the business no-shows.

How to run:

```bash
npm install
npm run dev
```

Open http://localhost:3000. No environment variables required. The browser talks directly to Stellar testnet Horizon and friendbot. Demo keypairs are generated in the browser, funded by friendbot, and stored only in localStorage. Testnet only, no real money.

Judge path, about two minutes:

1. On the home page, keep the Lagos caterer preset or edit it. Defaults are cancel in 5 minutes, service in 10 minutes, grace ends in 20 minutes.
2. Click "Lock deposit on Stellar testnet". Note the six digit completion code and the explorer link for the lock transaction.
3. Open the booking page. Check status, countdowns, rules timeline, balance ID, and explorer proof.
4. As Customer, reclaim inside the cancellation window, or create a second booking with short windows and wait for service time.
5. As Business, enter the completion code after service time and claim. Early claim attempts are rejected by the Stellar network with `op_cannot_claim`.

Checks:

```bash
npm test
npm run typecheck
npm run lint
npm run build
npm run smoke:testnet
```

`npm run smoke:testnet` locks and reclaims a real testnet deposit through `src/lib/stellar.ts` and prints transaction hashes. Secrets are never printed.

Key files: `src/lib/stellar.ts` predicate builder and retry-safe submission, `src/lib/booking.ts` status logic and completion code hashing, `src/lib/storage.ts` browser-only demo key storage, `src/app/page.tsx` create flow, `src/app/booking/page.tsx` booking page.

Honest limits are in README.md under "Honest demo limits". Completion code is an app level gate, time predicates are the on-chain enforcement. One browser plays both sides in this demo.

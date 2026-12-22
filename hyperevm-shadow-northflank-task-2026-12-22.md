# Development Task: HyperEVM Shadow Liquidation Bot on Northflank (Free Account)

**Date:** 2026-12-22
**Repo:** `~/code/hyperevm-liquidation-bot` (fork of `morpho-org/morpho-blue-liquidation-bot`, bot logic in TypeScript/viem)
**Predecessor plan:** `~/Downloads/hyperevm-shadow-plan-2026-12-20.md` — this task replaces its Tasks 1–9 execution target (laptop/systemd) with a Northflank deployment. The gate, focus markets, and shadow-only constraints are unchanged.

## Goal

Build the shadow (simulate-only, never sends) HyperEVM Morpho liquidation bot and run it 24/7 for 14 days on a **separate, new Northflank free (Sandbox) account**, then judge the pre-committed go/no-go gate:

- Capture ≥10% of real ≥$50-bonus liquidations in the 3 focus markets, AND
- Median realizable bonus among captures ≥ $50.

## Why Northflank, why a separate free account

- Northflank Sandbox (free, verified 2026-12-22 at northflank.com/pricing): up to $20/mo of resources, 2 services + 2 jobs + 1 database, **always-on, no sleeping**. Cheapest compute `nf-compute-50` (0.5 vCPU / 1 GB) is ~$12/mo — fits inside the $20 credit. A payment method is required at signup (abuse prevention; "no unexpected charges" within Sandbox limits).
- Separate account = blast-radius and billing isolation from any existing Northflank project (which holds a shared Postgres). Nothing from the existing account is reused; this account gets its own project, service, database, and secrets.
- Always-on matters: the 14-day measurement is worthless if the bot sleeps or dies with the laptop.

## Current state (verified 2026-12-22)

- Working copy is pristine upstream `main` @ `2b00762`; git status clean; remote is upstream morpho-org (no fork pushed yet).
- No shadow code exists yet (no `SHADOW_MODE`, no shadow logger, no head watcher).
- HyperEVM config untouched: `additionalMarketsWhitelist: []`, no pricers (`apps/config/src/config.ts`, `[hyperevm.id]` block ~line 139).
- No `.env`, no executor deployed on HyperEVM yet.
- Stock `Dockerfile` is Railway-specific and **broken as-is**: it `COPY vendor/` (directory does not exist), generates `.env` for `CHAIN_IDS="1 130 137 8453 747474"` (no 999), and assumes Railway-injected vars. Do not reuse it; write a Northflank Dockerfile (Task 6).
- Useful existing pieces: `handleTx` in `apps/client/src/bot.ts` already `simulateCalls` the liquidation before the send path (`writeContract`/Flashbots at ~line 282+); a Fastify health server exists (`apps/client/src/health.ts`, `GET /health`, port from `PORT`, default 3000); `script.ts` launches a bot for **every** chain in `chainConfigs` (needs a chain filter, Task 5).

## Hard constraints

- **Shadow only.** No live sends, ever, in this task. Structural guarantee, not a flag alone: the key given to Northflank is a **zero-balance** EOA, so even a bug cannot broadcast a funded tx.
- Flash-only economics still apply (the executor uses flash loans; no funded inventory) — unchanged from predecessor plan.
- Spend cap: ~$50 HYPE gas tank for the one-time executor deploy (kept on the laptop, never uploaded) + $0 Northflank (inside Sandbox $20/mo credit). Set/verify the account spending limit on signup so the card can never be charged unexpectedly.
- Never commit secrets. Never push to `main` (feature branch + PR, per repo CLAUDE.md). All config changes go in `apps/config`; secrets only via Northflank secret env vars.
- Focus markets exactly (chain 999):
  - WHYPE/USDC 77% — `0xd7d38220652d19c87099c3b23de9a70a1893620a050c635d1a94bd947c9c59a8`
  - kHYPE/USDC 77% — `0x96c47d3797394dd25e33f814216793a89d2e6edcc54d1dac3ab4c2b2d82a73b9` (not the larger `0xe7aa0468...` market)
  - UBTC/USDC 77% — `0x45af9c72aa97978e143a646498c8922058b7c6f18b6f7b05d7316c8cf7ab942f`

---

## Tasks

### Task 1: Fork + branch (code must be reachable by Northflank)

1. Fork `morpho-org/morpho-blue-liquidation-bot` to the user's GitHub (if not already), point `origin` at the fork, keep upstream as `upstream`.
2. Branch `feat/hyperevm-shadow-northflank` from `main`. All work below lands here; open a PR at the end. No direct pushes to `main`.
3. Baseline: `pnpm install && pnpm build && pnpm test:client` — record results (pre-existing failures noted, not fixed).

### Task 2: Northflank Sandbox account + guardrails

1. Sign up a **new** Northflank account (Sandbox/free). Add payment method only if demanded by signup; immediately set the spending limit / billing cap so charges beyond the $20/mo free resources are impossible.
2. Create project `hyperevm-shadow` in the region closest to Amsterdam the platform offers (HyperEVM latency measurements must be interpreted against this region — record the chosen region in the run log; see Risks).
3. Create the managed Postgres database (the account's 1 free database): `hyperevm-shadow-db`, smallest size. Record connection info — it is injected later as a secret env var, never committed.
4. Create the application service (deployment details in Task 6): combined service (CI/CD from git) from the fork, branch `feat/hyperevm-shadow-northflank`, Dockerfile build. Runtime size `nf-compute-50` (0.5 vCPU / 1 GB ≈ $12/mo, inside credit). **No public ports** — the health server port (3000) is a private port for Northflank health checks only.
5. Sanity-check the billing page: projected monthly cost ≤ $20 with the service + database at these sizes before deploying code.

### Task 3: HyperEVM config (focus markets + pricers)

Modify the `[hyperevm.id]` block in `apps/config/src/config.ts`:

- `additionalMarketsWhitelist: [ <the 3 market IDs above> ]`
- `pricers: ["defillama", "chainlink", "uniswapV3"]` (enables profitability checks; currently absent = no profit gate)
- Keep: Felix vault whitelist, `liquidationBufferBps: 50`, `useFlashbots: false`, venues `["liquidSwap", "erc20Wrapper", "erc4626", "uniswapV3"]`.
- Do NOT use `vaultWhitelist: "morpho-api"` (dynamic; pulls in dust markets).

Verify: `pnpm build:config` clean. Commit `feat(config): hyperevm focus markets + pricers`.

### Task 4: Executor deploy (one-time, from laptop — not Northflank)

1. Generate deployer EOA offline (`cast wallet new`). Fund $20–50 HYPE on HyperEVM. Funding txs are the **only** live sends in this whole task.
2. Local `.env` (gitignored — verify `git check-ignore .env`): `RPC_URL_999`, `LIQUIDATION_PRIVATE_KEY_999=<deployer key>`.
3. `pnpm deploy:executor` → record executor address; set `EXECUTOR_ADDRESS_999` locally; verify `owner()` on-chain via `cast call`.
4. The deployer key **never leaves the laptop.** Northflank gets a different, zero-balance key (Task 5).

### Task 5: Shadow mode + chain filter + latency (the core code change)

All in `apps/client` unless noted. Existing repo rules apply: strict TS, `bigint` for amounts, config only in `apps/config`, tests after changes.

1. **Chain filter:** patch `apps/client/src/script.ts` to honor `ONLY_CHAIN_IDS` (comma-separated env, e.g. `999`); default behavior (all chains) unchanged when unset. Northflank sets `ONLY_CHAIN_IDS=999` so no other-chain bots (and no other-chain keys) exist in the deployment.
2. **Shadow branch in `bot.ts` `handleTx`:** after the existing `simulateCalls` + `checkProfit` pass, if `SHADOW_MODE=1`, skip the entire TX EXECUTION block (no `writeContract`, no Flashbots) and emit a shadow event instead. Hard safety: in shadow mode the send code path must be unreachable — structure as an early return before it, and require `SHADOW_MODE=1` explicitly at startup for this deployment (fail fast on boot if unset, so a misconfigured deploy cannot silently go live-shaped).
3. **Shadow event** (extract from the simulation you already ran): `{ts, blockNumber, chainId: 999, marketId, borrower, seized, repaid, estBonusUsd, venue, gasUsed, simOk, simError, headAt, decisionAt, simDoneAt}`. Seized/repaid from balance deltas (`results[0]` vs `results[2]`) already computed for `checkProfit`; bonus USD via the pricers from Task 3. `bigint` everywhere; serialize as strings.
4. **Tests first:** failing test — shadow mode with a mock profitable opportunity asserts (a) zero `writeContract`/send calls, (b) exactly one shadow event emitted. Then implement to green; `pnpm test:client` stays green.
5. **Latency instrumentation:** `headWatcher.ts` racing free public WS endpoints `wss://hyperliquid-rpc.publicnode.com` + `wss://hyperliquid.drpc.org` `newHeads` (official `rpc.hyperliquid.xyz/evm` is HTTP-only). Log per-head arrival time per source; stamp `headAt`/`decisionAt`/`simDoneAt` on shadow events. If a head source is down, the other carries; log source gaps, don't crash.
6. **Zero-balance shadow key:** generate a fresh EOA with no funds; it is `LIQUIDATION_PRIVATE_KEY_999` on Northflank **only**. Simulations run `from` this address (eth_call needs no balance). Smoke-test locally once with this key to prove the full detect→simulate→log path works at zero balance before deploying.

### Task 6: Northflank containerization

1. New `Dockerfile.northflank` (leave the Railway Dockerfile untouched): `node:22-alpine`, `corepack enable` (pnpm 11 per `packageManager`), copy workspace manifests first for layer cache, `pnpm install --frozen-lockfile`, copy source, `pnpm build`, then run. No `vendor/` COPY. Add `.dockerignore` (`.git`, `node_modules`, `.env`).
2. Entrypoint: Northflank injects env vars natively, but `pnpm liquidate` runs `tsx ... --env-file=.env`. Either generate `.env` from the injected vars in the entrypoint (only the 999 trio + `SHADOW_MODE` + `ONLY_CHAIN_IDS`), or patch the `liquidate` script to not require `--env-file` when vars are already present. Pick one; `.env` must be generated at container start, never baked into the image.
3. `EXPOSE 3000`; configure Northflank health check `GET /health` on the private port. No public ingress.
4. Build-resource risk: TypeScript/pnpm builds can exceed 1 GB RAM. If the combined-service build OOMs at `nf-compute-50`, fallback: build the image in GitHub Actions and push to a registry, deploy on Northflank as an image-pull deployment service (runtime stays 0.5 vCPU/1 GB). Do not solve build OOM by permanently upsizing runtime beyond the $20 credit.
5. Verify locally first: `docker build -f Dockerfile.northflank .` and a 10-minute local run (Task 5 smoke test) before any Northflank deploy.

### Task 7: Shadow-event sink — Postgres (primary) + stdout (backup)

Events must survive container restarts and be queryable for the day-14 gate without volume juggling. The service is **stateless** (any `.cache` the data provider writes is rebuildable on boot; no persistent volume in v1).

1. Add `pg` dependency. On boot, `CREATE TABLE IF NOT EXISTS shadow_events (...)` matching the Task 5 event schema (all amounts `TEXT`/numeric-as-string; timestamps `timestamptz`; plus `head_at`, `decision_at`, `sim_done_at`). Migration is idempotent DDL at startup — no migration framework.
2. Logger: buffered batch insert (flush every ~5 s or 50 events, whichever first), connection from `DATABASE_URL` secret env. **Logging must never crash or block the bot:** on DB error, log the event as a JSON line to stdout and continue (Northflank retains stdout logs — this is the backup sink and the recovery path if Postgres is down).
3. Every event is also emitted as one structured JSON line to stdout with prefix `SHADOW_EVENT`, regardless of DB success. (Log volume is fine: events are rare outside cascades.)
4. Retention/size sanity: at expected event rates this is MBs over 14 days; smallest DB tier suffices. No rotation job.
5. Export path for analysis: `pg_dump` or `COPY ... TO CSV` via Northflank DB access at day 14 (Task 9). Verify export works on day 1 with the smoke-test rows — do not discover export problems on day 14.

### Task 8: Deploy + 14-day unattended run

1. Northflank secret env vars (dashboard, never git): `SHADOW_MODE=1`, `ONLY_CHAIN_IDS=999`, `RPC_URL_999` (dedicated provider key preferred; public `https://rpc.hyperliquid.xyz/evm` acceptable for smoke test but may rate-limit over 14 days — decide before day 1 and record choice), `EXECUTOR_ADDRESS_999`, `LIQUIDATION_PRIVATE_KEY_999` (zero-balance shadow key), `DATABASE_URL`, `PORT=3000`.
2. Deploy from the feature branch. Acceptance for deploy: build green, `/health` green, container logs show HyperEVM bot started, chain filter = 999 only, first shadow events landing in Postgres (`SELECT count(*) FROM shadow_events`) with zero on-chain sends from the shadow address (verify shadow address tx count on explorer stays 0 for the whole run).
3. Auto-restart is platform-provided: crashes/restarts redeploy the container; stateless service + Postgres sink means no data loss beyond in-flight buffered events (stdout backup covers those). Configure the Northflank restart/health behavior explicitly; do not assume defaults.
4. Daily 2-minute check (scriptable via Northflank CLI/API or dashboard): service up, health green, event count increasing on cascade days, `SELECT max(ts)` fresh within ~1 h. **Alert condition:** zero events for 24 h while HyperEVM had liquidations → investigate same day (RPC rate-limit is suspect #1). Crash-looping >3×/day → fix forward on the branch; never "fix" by enabling sends.
5. Log every deploy, config change, and incident with timestamps in the run log (new `analysis/run-log.md` in repo). Config changes mid-run must be noted — they affect gate comparability.

### Task 9: Day-14 analysis + gate decision

1. Export `shadow_events` (Task 7.5). Join with actual HyperEVM liquidations (Morpho API txHash → receipt block) for the 3 focus markets over the run window.
2. Classify each real ≥$50-bonus event: captured (we simulated profitable before the actual block) / simulated-but-late / missed-detection / unprofitable-after-gas. Compute capture % and median realizable bonus; latency stage medians from `head_at`/`decision_at`/`sim_done_at`.
3. Optional if time (week 1, timeboxed): pinned-block replay — anvil fork of a December cascade block, run executor sim at N−1. Public RPC archive availability is the open question; record exact result/error either way, no silent skipping.
4. Apply the gate mechanically:
   - **GO live (dust):** capture ≥10% AND median realizable ≥$50 → next step is a separate live-deployment task (funded key handling, gas budget, EU VPS); not part of this task.
   - **NO-GO:** park it; write the reason; redirect effort per predecessor plan (Avalanche screen / cross-DEX arb).
5. Teardown regardless of outcome unless GO: pause/scale service to 0 and delete or suspend the database after export, so the free account accrues nothing. Record final spend (expected: $0 Northflank + executor gas only).

---

## Acceptance criteria (whole task)

- [ ] 14 consecutive days of shadow events in Northflank Postgres (exported CSV archived), service uptime logged with gaps explained.
- [ ] Zero live sends from the shadow key for the entire run (explorer tx count = 0); executor deploy is the only funded tx.
- [ ] Gate computed from data in `analysis/day14.md`; GO/NO-GO written down with numbers.
- [ ] Total spend ≤ executor gas (~$20–50 HYPE) + $0 Northflank; teardown done, billing page shows no charges.
- [ ] All code on `feat/hyperevm-shadow-northflank` via PR; `pnpm test:client` green; no secrets in git history (`git log -p` spot-check).

## Out of scope

Live sends / gas budgeting, funded keys on any host, Project-X venue, archive-RPC subscription, the EU VPS live host, funding-carry leg, persistent volumes, horizontal scaling, public ports/ingress.

## Risks & decisions to record

- **Region latency skew:** shadow latency is measured from the Northflank region, not the eventual live host (Amsterdam). If the gate passes marginally, treat capture % as optimistic/pessimistic accordingly — the recorded region + head-arrival lag distribution is the evidence. Pick the offered region closest to Amsterdam.
- **Public RPC rate limits** over 14 days (HTTP polling + Morpho API). Mitigation: dedicated RPC key; watch for the 24 h zero-event alert.
- **Build OOM at 1 GB:** fallback in Task 6.4 (CI-built image, pull-deploy).
- **Sandbox terms:** free tier is for development/testing; keep the account purely for this measurement and tear down after — do not build production dependencies on it.
- **Postgres on free tier:** smallest tier may have storage/CPU caps; event volume is tiny, but verify limits at provisioning (Task 2.3) and record them.

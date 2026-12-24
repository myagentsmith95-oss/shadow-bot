# HyperEVM Flashloan Arbitrage Scanner — Run Log

## 2026-12-23 — Initial scanner

- Branch: `feat/hyperevm-arb-scanner` (based on current shadow branch; separate Northflank service).
- Scope: **read-only exact-quote scanner** for atomic flashloan-compatible cross-DEX arbitrage on HyperEVM. No transactions are sent.
- Configured pools:
  - `WHYPE/USDC`: Project X (0.05% and 0.3%), Nest, KittenSwap, HyperSwap V3 (0.3%).
  - `UBTC/USDC`: Project X (0.3%), Nest.
  - `kHYPE/WHYPE`: Project X (0.01%), Nest, HyperSwap V3 (0.01%).
- Quote sources:
  - Project X / HyperSwap V3 QuoterV2-style `quoteExactInputSingle`.
  - NestAlgebra4 and KittenSwap Algebra5 quoter ABIs.
  - Pool spot state read via `multicall` (`slot0` / `globalState`).
- Flashloan source identified: Morpho Blue (`0x68e37dE8d93d3496ae143F2E900490f6280C57cD`) holds
  USDC ~5.08M, WHYPE ~420.7k, UBTC ~41.1, kHYPE ~1.005M for zero-fee `flashLoan`.
- Local dry run at `2026-12-23T19:29:15Z`: `10/10` pools read, 3 pairs evaluated, 2 pairs above 5 bps marginal threshold, max marginal spread ~`16.7 bps` on `WHYPE/USDC`, 16 exact quotes OK, **0 positive-profit opportunities** in that scan.
- Poll interval: 10s; rate limit 15 RPS burst 5; quote evaluation limited to best buy/sell venue per pair and 4 sizes to stay within Chainstack free quota (~3M requests/month).
- Next: push branch, build `Dockerfile.arb`, deploy second Northflank service, monitor `ARB_SUMMARY`/`arb_opportunities`.

## 2026-12-23 19:33 UTC — Deployed on Northflank

- Service `hyperevm-arb-scanner` created in project `hyperevm-shadow` from `myagentsmith95-oss/shadow-bot`, branch `feat/hyperevm-arb-scanner`, Dockerfile `/Dockerfile.arb`.
- Runtime plan `nf-compute-10` (0.1 vCPU / 256 MB), build plan `nf-compute-400-16`; private health port `3000`, readiness `/health` initialDelay 90 s, timeout 10 s, failureThreshold 5.
- Secret group `hyperevm-arb-secrets` restricted to this service contains `RPC_URL_999` (Chainstack) and `DATABASE_URL` (same project Postgres). Same Postgres now has `shadow_events` (3 rows) and `arb_opportunities` (0 rows at verification).
- Build `fast-creation-3338` for commit `283ab27` SUCCESS; deployment COMPLETED at `2026-12-23T19:33:38Z`; container `hyperevm-arb-scanner-57c696cdd-q9zft` RUNNING with 0 restarts; readiness probe HTTP 200.
- Scanner live behavior: 12 scans by 19:34 UTC; 10/10 pools read per scan; 1–2 pairs above 5 bps marginal threshold per scan; max marginal spread ~12–14 bps (UBTC/USDC, WHYPE/USDC); exact quote rounds show 0 gross-positive opportunities so far (round-trip fees/slippage consume the spread). `ARB_SUMMARY`/`ARB_EVENT` logging active; DB sink ready.
- Safety: read-only scanner; no private key/executor used; no new live transactions.

## 2026-12-24 08:12 UTC — Day 1 daily check

- **Service:** `hyperevm-arb-scanner` deployment COMPLETED on commit `6e11ac7`; container `hyperevm-arb-scanner-5c7bf745fb-cxbnq` RUNNING, `restartCount=0`, readiness `/health` HTTP 200.
- **Scanner liveness:** logs show `4524` scans completed by `08:11:27Z`; every scan reads `10/10` pools (`poolsFailed=0`), `quotesFailed=0`; pairs above 5 bps threshold: 2 per summary; max marginal spread observed ~`10.9–18.9 bps` over the day.
- **Postgres `arb_opportunities`:** **3 profitable rows**, all at `2026-12-24T05:31:13Z` on `WHYPE/USDC`, buy `Nest` → sell `Project X`:
  - size `$100`: gross `0.036127 USDC`, net `0.017570 USDC`
  - size `$500`: gross `0.166159 USDC`, net `0.147602 USDC`
  - size `$2,000`: gross `0.447554 USDC`, net `0.428997 USDC`
- **Interpretation:** first real executable-quote opportunity confirmed, but it was a single 10-second observation window across three sizes; frequency is still too low to justify a live executor. Continue read-only collection, watch for repeat opportunities/cascades, and keep shadow service untouched.
- **Safety:** scanner is read-only; no new live sends (shadow nonce 0, deployer nonce 2).

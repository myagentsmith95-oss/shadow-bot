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

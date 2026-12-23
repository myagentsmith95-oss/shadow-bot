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

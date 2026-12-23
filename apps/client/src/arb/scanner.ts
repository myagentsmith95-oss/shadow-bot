import {
  hyperevm,
  hyperevmArbConfig,
  type ArbConfig,
  type ArbPoolConfig,
  type ArbTokenSymbol,
} from "@morpho-blue-liquidation-bot/config";
import {
  createPublicClient,
  formatUnits,
  http,
  parseUnits,
  type Address,
  type PublicClient,
} from "viem";
import { call, getBlockNumber, getGasPrice, multicall } from "viem/actions";

import { createRateLimitedFetch } from "../utils/rateLimitedFetch.js";

import { decodeFirstUint256, encodeQuoteCalldata, poolPriceQuotePerBase } from "./quote.js";
import type { ArbOpportunityEvent, ArbOpportunitySink } from "./sink.js";

const slot0Abi = [
  {
    type: "function",
    name: "slot0",
    stateMutability: "view",
    inputs: [],
    outputs: [
      { name: "sqrtPriceX96", type: "uint160" },
      { name: "tick", type: "int24" },
      { name: "observationIndex", type: "uint16" },
      { name: "observationCardinality", type: "uint16" },
      { name: "observationCardinalityNext", type: "uint16" },
      { name: "feeProtocol", type: "uint8" },
      { name: "unlocked", type: "bool" },
    ],
  },
] as const;

const globalStateAbi = [
  {
    type: "function",
    name: "globalState",
    stateMutability: "view",
    inputs: [],
    outputs: [
      { name: "price", type: "uint160" },
      { name: "tick", type: "int24" },
      { name: "lastFee", type: "uint16" },
      { name: "pluginConfig", type: "uint8" },
      { name: "communityFee", type: "uint16" },
      { name: "unlocked", type: "bool" },
    ],
  },
] as const;

export interface ArbScannerOptions {
  config?: ArbConfig;
  rpcUrl: string;
  sink: ArbOpportunitySink;
  logTag?: string;
  client?: PublicClient;
}

interface PoolSpot {
  pool: ArbPoolConfig;
  price: number;
}

interface ScannerStats {
  poolsRead: number;
  poolsFailed: number;
  pairsEvaluated: number;
  pairsAboveThreshold: number;
  maxGrossSpreadBps: number;
  maxSpreadPair: string | null;
  quotesOk: number;
  quotesFailed: number;
  opportunities: number;
}

export class ArbScanner {
  private readonly config: ArbConfig;
  private readonly client: PublicClient;
  private readonly sink: ArbOpportunitySink;
  private readonly logTag: string;
  private readonly poolById: Map<string, ArbPoolConfig>;
  private scanCount = 0;
  private stopped = false;
  private loopPromise: Promise<void> | null = null;

  constructor(options: ArbScannerOptions) {
    this.config = options.config ?? hyperevmArbConfig;
    this.sink = options.sink;
    this.logTag = options.logTag ?? "[arb-scanner]: ";

    const transport = http(options.rpcUrl, {
      fetchFn: createRateLimitedFetch(this.config.rpcRateLimit),
    });
    this.client =
      options.client ??
      createPublicClient({
        chain: hyperevm,
        transport,
      });

    this.poolById = new Map(this.config.pools.map((pool) => [pool.id, pool]));
  }

  stop(): void {
    this.stopped = true;
  }

  async runLoop(): Promise<void> {
    if (this.loopPromise) return this.loopPromise;

    this.loopPromise = (async () => {
      while (!this.stopped) {
        const started = Date.now();
        try {
          await this.scanOnce();
        } catch (error) {
          console.error(`${this.logTag}scan cycle failed:`, error);
        }

        const elapsed = Date.now() - started;
        const waitMs = Math.max(0, this.config.pollIntervalMs - elapsed);
        if (!this.stopped && waitMs > 0) {
          await new Promise((resolve) => setTimeout(resolve, waitMs));
        }
      }
    })();

    return this.loopPromise;
  }

  async scanOnce(): Promise<ScannerStats> {
    const stats: ScannerStats = {
      poolsRead: 0,
      poolsFailed: 0,
      pairsEvaluated: 0,
      pairsAboveThreshold: 0,
      maxGrossSpreadBps: 0,
      maxSpreadPair: null,
      quotesOk: 0,
      quotesFailed: 0,
      opportunities: 0,
    };

    const [blockNumber, gasPrice, sqrtPrices] = await Promise.all([
      getBlockNumber(this.client),
      getGasPrice(this.client),
      this.readPoolSqrtPrices(stats),
    ]);

    const hypeUsdPrice = this.computeHypeUsdPrice(sqrtPrices);

    for (const pair of this.config.pairs) {
      stats.pairsEvaluated += 1;
      const baseToken = this.token(pair.base);
      const quoteToken = this.token(pair.quote);

      const spots: PoolSpot[] = [];
      for (const poolId of pair.poolIds) {
        const pool = this.poolById.get(poolId);
        if (!pool) continue;
        const sqrtPriceX96 = sqrtPrices.get(poolId);
        if (sqrtPriceX96 === undefined) continue;

        try {
          const price = poolPriceQuotePerBase(
            pool,
            this.config.tokens,
            sqrtPriceX96,
            pair.base,
            pair.quote,
          );
          if (Number.isFinite(price) && price > 0) {
            spots.push({ pool, price });
          }
        } catch (error) {
          console.warn(`${this.logTag}price computation failed for ${poolId}:`, error);
        }
      }

      if (spots.length < 2) continue;

      const buySorted = [...spots].sort((a, b) => a.price - b.price);
      const sellSorted = [...spots].sort((a, b) => b.price - a.price);
      const bestBuy = buySorted[0];
      const bestSell = sellSorted[0];
      if (!bestBuy || !bestSell || bestBuy.pool.id === bestSell.pool.id) continue;

      const grossSpreadBps = (bestSell.price / bestBuy.price - 1) * 10_000;
      if (grossSpreadBps > stats.maxGrossSpreadBps) {
        stats.maxGrossSpreadBps = grossSpreadBps;
        stats.maxSpreadPair = pair.id;
      }
      if (grossSpreadBps < this.config.minGrossSpreadBps) continue;

      stats.pairsAboveThreshold += 1;
      const buyCandidates = buySorted.slice(0, 1);
      const sellCandidates = sellSorted.slice(0, 1);

      for (const sizeQuote of pair.sizesQuote) {
        let amountQuoteIn: bigint;
        try {
          amountQuoteIn = parseUnits(sizeQuote, quoteToken.decimals);
        } catch {
          continue;
        }
        if (amountQuoteIn <= 0n) continue;

        const gasCostQuote = this.gasCostInQuote(gasPrice, pair.quote, hypeUsdPrice);

        for (const buySpot of buyCandidates) {
          let amountBaseOut: bigint;
          try {
            amountBaseOut = await this.quote(
              buySpot.pool,
              quoteToken.address,
              baseToken.address,
              amountQuoteIn,
            );
            stats.quotesOk += 1;
          } catch {
            stats.quotesFailed += 1;
            continue;
          }
          if (amountBaseOut <= 0n) continue;

          for (const sellSpot of sellCandidates) {
            if (sellSpot.pool.id === buySpot.pool.id) continue;

            let quoteOut: bigint;
            try {
              quoteOut = await this.quote(
                sellSpot.pool,
                baseToken.address,
                quoteToken.address,
                amountBaseOut,
              );
              stats.quotesOk += 1;
            } catch {
              stats.quotesFailed += 1;
              continue;
            }

            const grossProfitQuote = quoteOut - amountQuoteIn;
            if (grossProfitQuote <= 0n) continue;

            const netProfitQuote = grossProfitQuote - gasCostQuote;
            const profitable = netProfitQuote > 0n;

            const event: ArbOpportunityEvent = {
              ts: new Date().toISOString(),
              blockNumber: blockNumber.toString(),
              pair: pair.id,
              buyVenue: buySpot.pool.venue,
              sellVenue: sellSpot.pool.venue,
              quoteToken: pair.quote,
              sizeQuote,
              amountBase: amountBaseOut.toString(),
              quoteIn: amountQuoteIn.toString(),
              quoteOut: quoteOut.toString(),
              grossProfitQuote: grossProfitQuote.toString(),
              gasCostQuote: gasCostQuote.toString(),
              netProfitQuote: netProfitQuote.toString(),
              profitable,
            };

            stats.opportunities += 1;
            this.sink.record(event);
            console.log(
              `${this.logTag}opportunity pair=${pair.id} size=${sizeQuote} ${pair.quote} buy=${buySpot.pool.venue} sell=${sellSpot.pool.venue} gross=${formatUnits(
                grossProfitQuote,
                quoteToken.decimals,
              )} ${pair.quote} net=${formatUnits(netProfitQuote, quoteToken.decimals)} ${pair.quote} spreadBps=${grossSpreadBps.toFixed(1)}`,
            );
          }
        }
      }
    }

    this.scanCount += 1;
    if (this.scanCount === 1 || this.scanCount % 12 === 0) {
      console.log(
        `ARB_SUMMARY ${JSON.stringify({
          ts: new Date().toISOString(),
          scans: this.scanCount,
          blockNumber: blockNumber.toString(),
          gasPriceWei: gasPrice.toString(),
          hypeUsdPrice,
          ...stats,
        })}`,
      );
    }

    return stats;
  }

  private token(symbol: ArbTokenSymbol) {
    const token = this.config.tokens[symbol];
    if (!token) throw new Error(`Unknown token ${symbol}`);
    return token;
  }

  private async readPoolSqrtPrices(stats: ScannerStats): Promise<Map<string, bigint>> {
    const result = new Map<string, bigint>();
    const univ3Pools = this.config.pools.filter((pool) => pool.kind === "univ3");
    const algebraPools = this.config.pools.filter((pool) => pool.kind === "algebra");

    const [univ3Results, algebraResults] = await Promise.all([
      univ3Pools.length > 0
        ? multicall(this.client, {
            contracts: univ3Pools.map((pool) => ({
              address: pool.pool,
              abi: slot0Abi,
              functionName: "slot0" as const,
            })),
            allowFailure: true,
          })
        : Promise.resolve([]),
      algebraPools.length > 0
        ? multicall(this.client, {
            contracts: algebraPools.map((pool) => ({
              address: pool.pool,
              abi: globalStateAbi,
              functionName: "globalState" as const,
            })),
            allowFailure: true,
          })
        : Promise.resolve([]),
    ]);

    const collect = (
      pools: ArbPoolConfig[],
      results: readonly (
        | { status: "success"; result: readonly unknown[] }
        | { status: "failure"; error: Error }
      )[],
    ) => {
      pools.forEach((pool, index) => {
        const response = results[index];
        if (!response || response.status !== "success") {
          stats.poolsFailed += 1;
          return;
        }
        const sqrtPriceX96 = response.result[0];
        if (typeof sqrtPriceX96 !== "bigint" || sqrtPriceX96 <= 0n) {
          stats.poolsFailed += 1;
          return;
        }
        stats.poolsRead += 1;
        result.set(pool.id, sqrtPriceX96);
      });
    };

    collect(univ3Pools, univ3Results as never);
    collect(algebraPools, algebraResults as never);
    return result;
  }

  private computeHypeUsdPrice(sqrtPrices: Map<string, bigint>): number | undefined {
    const pair = this.config.pairs.find(
      (candidate) => candidate.base === "WHYPE" && candidate.quote === "USDC",
    );
    if (!pair) return undefined;

    const prices: number[] = [];
    for (const poolId of pair.poolIds) {
      const pool = this.poolById.get(poolId);
      const sqrtPriceX96 = sqrtPrices.get(poolId);
      if (!pool || sqrtPriceX96 === undefined) continue;
      try {
        prices.push(poolPriceQuotePerBase(pool, this.config.tokens, sqrtPriceX96, "WHYPE", "USDC"));
      } catch {
        // ignore invalid pool
      }
    }

    if (prices.length === 0) return undefined;
    prices.sort((a, b) => a - b);
    return prices[Math.floor(prices.length / 2)];
  }

  private gasCostInQuote(
    gasPrice: bigint,
    quoteSymbol: ArbTokenSymbol,
    hypeUsdPrice: number | undefined,
  ): bigint {
    const gasWei = gasPrice * this.config.gasLimitEstimate;
    if (quoteSymbol === "WHYPE") {
      return gasWei;
    }
    if (quoteSymbol === "USDC" && hypeUsdPrice !== undefined && Number.isFinite(hypeUsdPrice)) {
      const hypeAmount = Number(formatUnits(gasWei, 18));
      const usd = hypeAmount * hypeUsdPrice;
      if (usd > 0 && Number.isFinite(usd)) {
        return parseUnits(usd.toFixed(6), 6);
      }
    }
    return 0n;
  }

  private async quote(
    pool: ArbPoolConfig,
    tokenIn: Address,
    tokenOut: Address,
    amountIn: bigint,
  ): Promise<bigint> {
    const data = encodeQuoteCalldata({
      quoterKind: pool.quoterKind,
      tokenIn,
      tokenOut,
      amountIn,
      fee: pool.fee,
    });
    const output = await call(this.client, {
      to: pool.quoter,
      data,
    });
    return decodeFirstUint256(output.data);
  }
}

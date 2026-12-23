import { hyperevmArbConfig } from "@morpho-blue-liquidation-bot/config";
import { toHex } from "viem";
import { describe, expect, it } from "vitest";

import {
  decodeFirstUint256,
  encodeQuoteCalldata,
  poolPriceQuotePerBase,
  sqrtPriceX96ToQuotePerBase,
} from "../../../src/arb/quote.js";

describe("arb quote math", () => {
  it("decodes the first uint256 from a quote response", () => {
    const first = toHex(1_000_000_000_000_000_000n, { size: 32 });
    const data =
      `${first}0000000000000000000000000000000000000000000000000000000000000002` as const;
    expect(decodeFirstUint256(data)).toBe(1_000_000_000_000_000_000n);
  });

  it("rejects empty quote output", () => {
    expect(() => decodeFirstUint256("0x")).toThrow();
    expect(() => decodeFirstUint256(undefined)).toThrow();
  });

  it("converts sqrtPriceX96 to a human quote/base price for USDC/WHYPE", () => {
    const sqrtPriceX96 = 656097998380138525162826n;
    const price = sqrtPriceX96ToQuotePerBase({
      sqrtPriceX96,
      token0Decimals: 18,
      token1Decimals: 6,
      baseIsToken0: true,
    });
    expect(price).toBeGreaterThan(50);
    expect(price).toBeLessThan(100);
  });

  it("supports inverted base orientation (kHYPE/WHYPE)", () => {
    const sqrtPriceX96 = 656097998380138525162826n;
    const direct = sqrtPriceX96ToQuotePerBase({
      sqrtPriceX96,
      token0Decimals: 18,
      token1Decimals: 18,
      baseIsToken0: true,
    });
    const inverted = sqrtPriceX96ToQuotePerBase({
      sqrtPriceX96,
      token0Decimals: 18,
      token1Decimals: 18,
      baseIsToken0: false,
    });
    expect(inverted).toBeCloseTo(1 / direct, 10);
  });

  it("encodes different quoter ABIs without throwing", () => {
    const tokenIn = "0xb88339CB7199b77E23DB6E890353E22632Ba630f";
    const tokenOut = "0x5555555555555555555555555555555555555555";
    const univ3 = encodeQuoteCalldata({
      quoterKind: "univ3",
      tokenIn,
      tokenOut,
      amountIn: 1_000_000n,
      fee: 500,
    });
    const algebra4 = encodeQuoteCalldata({
      quoterKind: "algebra4",
      tokenIn,
      tokenOut,
      amountIn: 1_000_000n,
    });
    const algebra5 = encodeQuoteCalldata({
      quoterKind: "algebra5",
      tokenIn,
      tokenOut,
      amountIn: 1_000_000n,
    });
    expect(univ3).toMatch(/^0x/);
    expect(algebra4).toMatch(/^0x/);
    expect(algebra5).toMatch(/^0x/);
    expect(univ3).not.toBe(algebra4);
    expect(algebra4).not.toBe(algebra5);
  });

  it("computes pair price from a configured pool", () => {
    const pool = hyperevmArbConfig.pools.find((p) => p.id === "project-x-usdc-whype-500");
    expect(pool).toBeDefined();
    if (!pool) return;
    const price = poolPriceQuotePerBase(
      pool,
      hyperevmArbConfig.tokens,
      656097998380138525162826n,
      "WHYPE",
      "USDC",
    );
    expect(price).toBeGreaterThan(50);
  });
});

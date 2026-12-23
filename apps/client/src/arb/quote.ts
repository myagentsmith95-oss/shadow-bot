import type {
  ArbPoolConfig,
  ArbQuoterKind,
  ArbTokenConfig,
} from "@morpho-blue-liquidation-bot/config";
import { encodeFunctionData, zeroAddress, type Address, type Hex } from "viem";

const univ3QuoterAbi = [
  {
    type: "function",
    name: "quoteExactInputSingle",
    stateMutability: "nonpayable",
    inputs: [
      {
        name: "params",
        type: "tuple",
        components: [
          { name: "tokenIn", type: "address" },
          { name: "tokenOut", type: "address" },
          { name: "amountIn", type: "uint256" },
          { name: "fee", type: "uint24" },
          { name: "sqrtPriceLimitX96", type: "uint160" },
        ],
      },
    ],
    outputs: [{ name: "amountOut", type: "uint256" }],
  },
] as const;

const algebra4QuoterAbi = [
  {
    type: "function",
    name: "quoteExactInputSingle",
    stateMutability: "nonpayable",
    inputs: [
      {
        name: "params",
        type: "tuple",
        components: [
          { name: "tokenIn", type: "address" },
          { name: "tokenOut", type: "address" },
          { name: "amountIn", type: "uint256" },
          { name: "limitSqrtPrice", type: "uint160" },
        ],
      },
    ],
    outputs: [{ name: "amountOut", type: "uint256" }],
  },
] as const;

const algebra5QuoterAbi = [
  {
    type: "function",
    name: "quoteExactInputSingle",
    stateMutability: "nonpayable",
    inputs: [
      {
        name: "params",
        type: "tuple",
        components: [
          { name: "tokenIn", type: "address" },
          { name: "tokenOut", type: "address" },
          { name: "deployer", type: "address" },
          { name: "amountIn", type: "uint256" },
          { name: "limitSqrtPrice", type: "uint160" },
        ],
      },
    ],
    outputs: [{ name: "amountOut", type: "uint256" }],
  },
] as const;

export function decodeFirstUint256(data: Hex | undefined): bigint {
  if (!data || data.length < 66 || data === "0x") {
    throw new Error(`Empty or malformed quote response: ${data ?? "undefined"}`);
  }
  return BigInt(`0x${data.slice(2, 66)}`);
}

export function sqrtPriceX96ToQuotePerBase(params: {
  sqrtPriceX96: bigint;
  token0Decimals: number;
  token1Decimals: number;
  baseIsToken0: boolean;
}): number {
  const sqrt = Number(params.sqrtPriceX96) / 2 ** 96;
  const token1PerToken0 = sqrt * sqrt * 10 ** (params.token0Decimals - params.token1Decimals);
  return params.baseIsToken0 ? token1PerToken0 : 1 / token1PerToken0;
}

export function encodeQuoteCalldata(params: {
  quoterKind: ArbQuoterKind;
  tokenIn: Address;
  tokenOut: Address;
  amountIn: bigint;
  fee?: number;
}): Hex {
  switch (params.quoterKind) {
    case "univ3":
      return encodeFunctionData({
        abi: univ3QuoterAbi,
        functionName: "quoteExactInputSingle",
        args: [
          {
            tokenIn: params.tokenIn,
            tokenOut: params.tokenOut,
            amountIn: params.amountIn,
            fee: params.fee ?? 0,
            sqrtPriceLimitX96: 0n,
          },
        ],
      });
    case "algebra4":
      return encodeFunctionData({
        abi: algebra4QuoterAbi,
        functionName: "quoteExactInputSingle",
        args: [
          {
            tokenIn: params.tokenIn,
            tokenOut: params.tokenOut,
            amountIn: params.amountIn,
            limitSqrtPrice: 0n,
          },
        ],
      });
    case "algebra5":
      return encodeFunctionData({
        abi: algebra5QuoterAbi,
        functionName: "quoteExactInputSingle",
        args: [
          {
            tokenIn: params.tokenIn,
            tokenOut: params.tokenOut,
            deployer: zeroAddress,
            amountIn: params.amountIn,
            limitSqrtPrice: 0n,
          },
        ],
      });
  }
}

export function tokenBySymbol(
  tokens: Record<string, ArbTokenConfig>,
  symbol: string,
): ArbTokenConfig {
  const token = tokens[symbol];
  if (!token) throw new Error(`Unknown arbitrage token: ${symbol}`);
  return token;
}

export function poolPriceQuotePerBase(
  pool: ArbPoolConfig,
  tokens: Record<string, ArbTokenConfig>,
  sqrtPriceX96: bigint,
  baseSymbol: string,
  quoteSymbol: string,
): number {
  const token0 = tokenBySymbol(tokens, pool.token0);
  const token1 = tokenBySymbol(tokens, pool.token1);
  const baseIsToken0 = pool.token0 === baseSymbol && pool.token1 === quoteSymbol;
  const baseIsToken1 = pool.token1 === baseSymbol && pool.token0 === quoteSymbol;
  if (!baseIsToken0 && !baseIsToken1) {
    throw new Error(`Pool ${pool.id} does not match pair ${baseSymbol}/${quoteSymbol}`);
  }
  return sqrtPriceX96ToQuotePerBase({
    sqrtPriceX96,
    token0Decimals: token0.decimals,
    token1Decimals: token1.decimals,
    baseIsToken0,
  });
}

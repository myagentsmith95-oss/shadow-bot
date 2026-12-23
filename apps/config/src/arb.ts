import type { Address } from "viem";

export type ArbTokenSymbol = "WHYPE" | "USDC" | "UBTC" | "kHYPE";

export interface ArbTokenConfig {
  symbol: ArbTokenSymbol;
  address: Address;
  decimals: number;
}

export type ArbQuoterKind = "univ3" | "algebra4" | "algebra5";
export type ArbPoolKind = "univ3" | "algebra";

export interface ArbPoolConfig {
  id: string;
  venue: string;
  kind: ArbPoolKind;
  pool: Address;
  quoter: Address;
  quoterKind: ArbQuoterKind;
  fee?: number;
  token0: ArbTokenSymbol;
  token1: ArbTokenSymbol;
}

export interface ArbPairConfig {
  id: string;
  base: ArbTokenSymbol;
  quote: ArbTokenSymbol;
  sizesQuote: string[];
  poolIds: string[];
}

export interface ArbConfig {
  chainId: 999;
  rpcRateLimit: {
    maxRequestsPerSecond: number;
    burst?: number;
  };
  pollIntervalMs: number;
  minGrossSpreadBps: number;
  gasLimitEstimate: bigint;
  tokens: Record<ArbTokenSymbol, ArbTokenConfig>;
  pools: ArbPoolConfig[];
  pairs: ArbPairConfig[];
}

export const hyperevmArbConfig: ArbConfig = {
  chainId: 999,
  rpcRateLimit: {
    maxRequestsPerSecond: 15,
    burst: 5,
  },
  pollIntervalMs: 10_000,
  minGrossSpreadBps: 5,
  gasLimitEstimate: 600_000n,
  tokens: {
    WHYPE: {
      symbol: "WHYPE",
      address: "0x5555555555555555555555555555555555555555",
      decimals: 18,
    },
    USDC: {
      symbol: "USDC",
      address: "0xb88339CB7199b77E23DB6E890353E22632Ba630f",
      decimals: 6,
    },
    UBTC: {
      symbol: "UBTC",
      address: "0x9FDBdA0A5e284c32744D2f17Ee5c74B284993463",
      decimals: 8,
    },
    kHYPE: {
      symbol: "kHYPE",
      address: "0xfD739d4e423301CE9385c1fb8850539D657C296D",
      decimals: 18,
    },
  },
  pools: [
    {
      id: "project-x-usdc-whype-500",
      venue: "Project X",
      kind: "univ3",
      pool: "0x6c9a33e3b592c0d65b3ba59355d5be0d38259285",
      quoter: "0x239F11a7A3E08f2B8110D4CA9F6B95d4c8865258",
      quoterKind: "univ3",
      fee: 500,
      token0: "WHYPE",
      token1: "USDC",
    },
    {
      id: "project-x-usdc-whype-3000",
      venue: "Project X",
      kind: "univ3",
      pool: "0x422e586c906eb241f784b4f5a633c2c7e59a2f54",
      quoter: "0x239F11a7A3E08f2B8110D4CA9F6B95d4c8865258",
      quoterKind: "univ3",
      fee: 3000,
      token0: "WHYPE",
      token1: "USDC",
    },
    {
      id: "nest-usdc-whype",
      venue: "Nest",
      kind: "algebra",
      pool: "0xbe512f5881b85c48d9c17bc5bb2be047d156d696",
      quoter: "0xBea20609A4772311c5b81F814Cd4f9ECaEF5DFAd",
      quoterKind: "algebra4",
      token0: "WHYPE",
      token1: "USDC",
    },
    {
      id: "kittenswap-usdc-whype",
      venue: "KittenSwap",
      kind: "algebra",
      pool: "0x65818645f86f5019680ad79ba7606943d672a5e9",
      quoter: "0xc58874216AFe47779ADED27B8AAd77E8Bd6eBEBb",
      quoterKind: "algebra5",
      token0: "WHYPE",
      token1: "USDC",
    },
    {
      id: "hyperswap-usdc-whype-3000",
      venue: "HyperSwap",
      kind: "univ3",
      pool: "0xe712d505572b3f84c1b4deb99e1beab9dd0e23c9",
      quoter: "0x03A918028f22D9E1473B7959C927AD7425A45C7C",
      quoterKind: "univ3",
      fee: 3000,
      token0: "WHYPE",
      token1: "USDC",
    },
    {
      id: "project-x-ubtc-usdc-3000",
      venue: "Project X",
      kind: "univ3",
      pool: "0xa4abf3edc4c470675c2dfd01b7e23a81a89cf24e",
      quoter: "0x239F11a7A3E08f2B8110D4CA9F6B95d4c8865258",
      quoterKind: "univ3",
      fee: 3000,
      token0: "UBTC",
      token1: "USDC",
    },
    {
      id: "nest-ubtc-usdc",
      venue: "Nest",
      kind: "algebra",
      pool: "0x10e8c38bf10f80316603011444d9a1ddc45781f5",
      quoter: "0xBea20609A4772311c5b81F814Cd4f9ECaEF5DFAd",
      quoterKind: "algebra4",
      token0: "UBTC",
      token1: "USDC",
    },
    {
      id: "project-x-khype-whype-100",
      venue: "Project X",
      kind: "univ3",
      pool: "0xbe352daf66af94ccf2012a154a67daef95facb91",
      quoter: "0x239F11a7A3E08f2B8110D4CA9F6B95d4c8865258",
      quoterKind: "univ3",
      fee: 100,
      token0: "WHYPE",
      token1: "kHYPE",
    },
    {
      id: "nest-khype-whype",
      venue: "Nest",
      kind: "algebra",
      pool: "0xa83d60b1a9ca6dd1d0d2d9275c700114f2f3a8d6",
      quoter: "0xBea20609A4772311c5b81F814Cd4f9ECaEF5DFAd",
      quoterKind: "algebra4",
      token0: "WHYPE",
      token1: "kHYPE",
    },
    {
      id: "hyperswap-khype-whype-100",
      venue: "HyperSwap",
      kind: "univ3",
      pool: "0x5cbe810071de393de35e574fb2830e16da794bab",
      quoter: "0x03A918028f22D9E1473B7959C927AD7425A45C7C",
      quoterKind: "univ3",
      fee: 100,
      token0: "WHYPE",
      token1: "kHYPE",
    },
  ],
  pairs: [
    {
      id: "WHYPE/USDC",
      base: "WHYPE",
      quote: "USDC",
      sizesQuote: ["100", "500", "2000", "10000"],
      poolIds: [
        "project-x-usdc-whype-500",
        "project-x-usdc-whype-3000",
        "nest-usdc-whype",
        "kittenswap-usdc-whype",
        "hyperswap-usdc-whype-3000",
      ],
    },
    {
      id: "UBTC/USDC",
      base: "UBTC",
      quote: "USDC",
      sizesQuote: ["100", "500", "2000", "10000"],
      poolIds: ["project-x-ubtc-usdc-3000", "nest-ubtc-usdc"],
    },
    {
      id: "kHYPE/WHYPE",
      base: "kHYPE",
      quote: "WHYPE",
      sizesQuote: ["1", "5", "20", "100"],
      poolIds: ["project-x-khype-whype-100", "nest-khype-whype", "hyperswap-khype-whype-100"],
    },
  ],
};

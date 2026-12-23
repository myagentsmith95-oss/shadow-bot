import { hyperevmArbConfig } from "@morpho-blue-liquidation-bot/config";

import { startHealthServer } from "../health.js";

import { ArbScanner } from "./scanner.js";
import { ArbOpportunitySink } from "./sink.js";

process.on("unhandledRejection", (reason) => {
  console.error("Unhandled rejection:", reason);
});

process.on("uncaughtException", (error) => {
  console.error("Uncaught exception:", error);
});

async function run() {
  const rpcUrl = process.env.RPC_URL_999;
  if (!rpcUrl) {
    console.error("[arb-scanner] RPC_URL_999 is required");
    process.exit(1);
  }

  const sink = new ArbOpportunitySink({
    logTag: "[arb-sink]: ",
    databaseUrl: process.env.DATABASE_URL,
  });
  sink.start();

  const scanner = new ArbScanner({
    config: hyperevmArbConfig,
    rpcUrl,
    sink,
    logTag: "[arb-scanner]: ",
  });

  const healthPort = Number.parseInt(process.env.PORT ?? "3000", 10);
  try {
    await startHealthServer(healthPort, "0.0.0.0");
  } catch (error) {
    console.error("[arb-scanner] Failed to start health server:", error);
  }

  console.log(
    `[arb-scanner] Starting HyperEVM cross-DEX quote scanner (${hyperevmArbConfig.pairs.length} pairs, ${hyperevmArbConfig.pools.length} pools, poll=${hyperevmArbConfig.pollIntervalMs}ms)`,
  );

  const shutdown = async (signal: string) => {
    console.log(`[arb-scanner] Received ${signal}; stopping`);
    scanner.stop();
    try {
      await new Promise((resolve) => setTimeout(resolve, 100));
      await sink.close();
    } catch (error) {
      console.error("[arb-scanner] Shutdown error:", error);
    }
    process.exit(0);
  };

  process.once("SIGTERM", () => void shutdown("SIGTERM"));
  process.once("SIGINT", () => void shutdown("SIGINT"));

  await scanner.runLoop();
}

void run();

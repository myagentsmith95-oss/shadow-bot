import pg from "pg";
import type { Pool } from "pg";

export interface ArbOpportunityEvent {
  ts: string;
  blockNumber: string;
  pair: string;
  buyVenue: string;
  sellVenue: string;
  quoteToken: string;
  sizeQuote: string;
  amountBase: string;
  quoteIn: string;
  quoteOut: string;
  grossProfitQuote: string;
  gasCostQuote: string;
  netProfitQuote: string;
  profitable: boolean;
}

const CREATE_SCHEMA_SQL = `
CREATE TABLE IF NOT EXISTS arb_opportunities (
  id BIGSERIAL PRIMARY KEY,
  ts TIMESTAMPTZ NOT NULL,
  block_number TEXT NOT NULL,
  pair TEXT NOT NULL,
  buy_venue TEXT NOT NULL,
  sell_venue TEXT NOT NULL,
  quote_token TEXT NOT NULL,
  size_quote TEXT NOT NULL,
  amount_base TEXT NOT NULL,
  quote_in TEXT NOT NULL,
  quote_out TEXT NOT NULL,
  gross_profit_quote TEXT NOT NULL,
  gas_cost_quote TEXT NOT NULL,
  net_profit_quote TEXT NOT NULL,
  profitable BOOLEAN NOT NULL
);
CREATE INDEX IF NOT EXISTS arb_opportunities_ts_idx ON arb_opportunities (ts);
CREATE INDEX IF NOT EXISTS arb_opportunities_pair_ts_idx ON arb_opportunities (pair, ts);
`;

const COLUMNS = [
  "ts",
  "block_number",
  "pair",
  "buy_venue",
  "sell_venue",
  "quote_token",
  "size_quote",
  "amount_base",
  "quote_in",
  "quote_out",
  "gross_profit_quote",
  "gas_cost_quote",
  "net_profit_quote",
  "profitable",
] as const;

function eventRow(event: ArbOpportunityEvent): unknown[] {
  return [
    event.ts,
    event.blockNumber,
    event.pair,
    event.buyVenue,
    event.sellVenue,
    event.quoteToken,
    event.sizeQuote,
    event.amountBase,
    event.quoteIn,
    event.quoteOut,
    event.grossProfitQuote,
    event.gasCostQuote,
    event.netProfitQuote,
    event.profitable,
  ];
}

export interface ArbSinkOptions {
  logTag?: string;
  databaseUrl?: string;
  flushIntervalMs?: number;
  batchSize?: number;
  poolFactory?: (connectionString: string) => Pool;
}

export class ArbOpportunitySink {
  private readonly logTag: string;
  private readonly databaseUrl?: string;
  private readonly flushIntervalMs: number;
  private readonly batchSize: number;
  private readonly poolFactory: (connectionString: string) => Pool;
  private pool?: Pool;
  private buffer: ArbOpportunityEvent[] = [];
  private flushTimer?: NodeJS.Timeout;
  private flushing: Promise<void> | null = null;
  private schemaReady = false;
  private schemaPromise: Promise<void> | null = null;
  private closed = false;

  constructor(options: ArbSinkOptions = {}) {
    this.logTag = options.logTag ?? "[arb-sink]: ";
    this.databaseUrl = options.databaseUrl;
    this.flushIntervalMs = options.flushIntervalMs ?? 5_000;
    this.batchSize = options.batchSize ?? 20;
    this.poolFactory =
      options.poolFactory ??
      ((connectionString) =>
        new pg.Pool({
          connectionString,
          max: 2,
          connectionTimeoutMillis: 5_000,
          idleTimeoutMillis: 30_000,
        }));
  }

  start(): void {
    if (!this.databaseUrl) {
      console.warn(
        `${this.logTag}DATABASE_URL is not set; ARB_EVENT output will go to stdout only`,
      );
      return;
    }

    this.pool = this.poolFactory(this.databaseUrl);
    this.pool.on("error", (error) => {
      console.error(`${this.logTag}Postgres pool error (scanner continues):`, error);
    });

    void this.ensureSchema().catch((error: unknown) => {
      console.error(`${this.logTag}Postgres schema init failed (will retry):`, error);
    });

    this.flushTimer = setInterval(() => {
      void this.flush();
    }, this.flushIntervalMs);
    this.flushTimer.unref?.();
  }

  record(event: ArbOpportunityEvent): void {
    console.log(`ARB_EVENT ${JSON.stringify(event)}`);

    if (!this.pool || this.closed) return;

    this.buffer.push(event);
    if (this.buffer.length >= this.batchSize) {
      void this.flush();
    }
  }

  async flush(): Promise<void> {
    if (this.closed) return;
    if (this.flushing) return this.flushing;

    this.flushing = this.flushOnce().finally(() => {
      this.flushing = null;
    });
    return this.flushing;
  }

  private async flushOnce(): Promise<void> {
    if (this.buffer.length === 0) return;

    const batch = this.buffer.splice(0, this.buffer.length);
    try {
      await this.ensureSchema();
      if (!this.pool) throw new Error("DATABASE_URL is not configured");
      await this.insertBatch(batch);
    } catch (error) {
      console.error(
        `${this.logTag}Postgres insert failed for ${batch.length} event(s); stdout fallback:`,
        error,
      );
      for (const event of batch) {
        console.log(`ARB_EVENT_DB_FALLBACK ${JSON.stringify(event)}`);
      }
    }
  }

  private ensureSchema(): Promise<void> {
    if (this.schemaReady) return Promise.resolve();
    if (this.schemaPromise) return this.schemaPromise;
    if (!this.pool) return Promise.reject(new Error("DATABASE_URL is not configured"));

    this.schemaPromise = this.pool
      .query(CREATE_SCHEMA_SQL)
      .then(() => {
        this.schemaReady = true;
      })
      .finally(() => {
        this.schemaPromise = null;
      });

    return this.schemaPromise;
  }

  private async insertBatch(batch: ArbOpportunityEvent[]): Promise<void> {
    if (!this.pool) throw new Error("DATABASE_URL is not configured");

    const rowsPerChunk = 50;
    for (let offset = 0; offset < batch.length; offset += rowsPerChunk) {
      const chunk = batch.slice(offset, offset + rowsPerChunk);
      const values: unknown[] = [];
      const placeholders: string[] = [];

      for (const event of chunk) {
        const row = eventRow(event);
        const start = values.length;
        placeholders.push(`(${row.map((_, index) => `$${start + index + 1}`).join(", ")})`);
        values.push(...row);
      }

      await this.pool.query(
        `INSERT INTO arb_opportunities (${COLUMNS.join(", ")}) VALUES ${placeholders.join(", ")}`,
        values,
      );
    }
  }

  async close(): Promise<void> {
    if (this.closed) return;
    this.closed = true;
    if (this.flushTimer) clearInterval(this.flushTimer);
    try {
      await this.flush();
      if (this.flushing) await this.flushing;
    } catch (error) {
      console.error(`${this.logTag}error during final flush:`, error);
    }
    try {
      await this.pool?.end();
    } catch (error) {
      console.error(`${this.logTag}error closing Postgres pool:`, error);
    }
  }
}

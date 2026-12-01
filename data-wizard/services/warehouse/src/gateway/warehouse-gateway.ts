/**
 * The warehouse access interface. Handlers depend only on this;
 * `sql-warehouse-gateway.ts` implements it with Bun.sql, and unit tests use a
 * fake.
 */
import type { CheckQuery, CheckResult, SampleRows, Schema } from "../types.ts";

/** A table named in a request. Names are matched exactly against the catalog. */
export interface TableRef {
  schema: string;
  table: string;
}

/** Read-only access to Postgres warehouses, addressed by connection URI. */
export interface WarehouseGateway {
  /**
   * Lists every table and view the connecting role can read, outside system schemas.
   * @param address - Postgres URI.
   * @returns Schemas sorted by name; each table's columns in table order.
   * @throws {HttpError} `502 warehouse_unavailable` when the warehouse can't be used.
   */
  describe(address: string): Promise<Schema[]>;
  /**
   * Reads up to `limit` rows from one table or view.
   * @param address - Postgres URI.
   * @param ref - Schema and table, as sent by the caller.
   * @param limit - Row limit (already validated).
   * @returns The rows, or `null` when the table is not in the catalog.
   * @throws {HttpError} `502 warehouse_unavailable` when the warehouse can't be used.
   */
  sample(address: string, ref: TableRef, limit: number): Promise<SampleRows | null>;
  /**
   * Runs a virtual table's compiled SELECT, wrapped as
   * `SELECT * FROM (<sql>) AS q LIMIT $1` in a READ ONLY transaction.
   * @param address - Postgres URI.
   * @param sql - One self-contained SELECT from the transform service.
   * @param limit - Row limit (already validated).
   * @throws {HttpError} `422 virtual_query_failed` with the Postgres message when the query fails;
   *   `502 warehouse_unavailable` when the warehouse can't be used.
   */
  query(address: string, sql: string, limit: number): Promise<Record<string, unknown>[]>;
  /**
   * Checks queries without writing anything: each must be one SELECT, is
   * prepared for its column types, probed for its column names, and read on
   * trial for `trialRows` rows. Each runs under its own savepoint, so one
   * failure doesn't stop the rest.
   * @param address - Postgres URI.
   * @param queries - Named queries.
   * @param trialRows - Rows read on trial.
   * @returns One result per query, in order.
   * @throws {HttpError} `502 warehouse_unavailable` when the warehouse can't be used.
   */
  check(address: string, queries: readonly CheckQuery[], trialRows: number): Promise<CheckResult[]>;
  /** Closes every open connection. */
  close(): Promise<void>;
}

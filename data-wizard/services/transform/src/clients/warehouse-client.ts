/**
 * Client for the warehouse service (`data-wizard/services/warehouse`): the
 * original description, a sample of the target table for the prompt, and the
 * read-only check of compiled virtual queries. This service never connects to
 * a warehouse itself.
 */
import { HttpError } from "../http.ts";
import type { CheckQuery, CheckResult, SampleRow, WarehouseDescription } from "../types.ts";
import { getJson, postJson, type FetchFn } from "./upstream.ts";

/** What the transform service needs from the warehouse service. */
export interface WarehouseClient {
  /** True when the warehouse service answers its health check. Never rejects. */
  ping(): Promise<boolean>;
  /**
   * Describes the original warehouse.
   * @param connectionId - Warehouse connection UUID.
   * @returns The description, or `null` when the connection does not exist (404).
   * @throws {HttpError} `502 warehouse_service_unavailable`.
   */
  describe(connectionId: string): Promise<WarehouseDescription | null>;
  /**
   * Reads the first rows of an original table.
   * @param connectionId - Warehouse connection UUID.
   * @param schema - Schema name.
   * @param table - Table name.
   * @param rows - Most rows.
   * @returns The rows, or `null` when the table does not exist (404).
   * @throws {HttpError} `502 warehouse_service_unavailable`.
   */
  sample(connectionId: string, schema: string, table: string, rows: number): Promise<SampleRow[] | null>;
  /**
   * Checks compiled virtual queries without writing (`POST /warehouse/virtual/check`).
   * @param connectionId - Warehouse connection UUID.
   * @param queries - Named queries.
   * @param trialRows - Rows read on trial.
   * @throws {HttpError} `502 warehouse_service_unavailable`.
   */
  check(connectionId: string, queries: readonly CheckQuery[], trialRows: number): Promise<CheckResult[]>;
}

/** Options for {@link createHttpWarehouseClient}. */
export interface HttpWarehouseClientOptions {
  /** Base URL without a trailing slash, e.g. `http://127.0.0.1:4002`. */
  baseUrl: string;
  /** Timeout for each call. */
  timeoutMs: number;
  /** `fetch` to use; tests inject a stub. Defaults to the global `fetch`. */
  fetchFn?: FetchFn;
}

/**
 * Builds the error for a failed warehouse service call.
 * @param detail - Short reason.
 */
function unavailable(detail: string): HttpError {
  return new HttpError(502, "warehouse_service_unavailable", `Warehouse service unavailable: ${detail}`);
}

/**
 * Reads `error.message` from an error body.
 * @param body - Parsed JSON.
 */
function errorMessage(body: unknown): string | undefined {
  const message = (body as { error?: { message?: unknown } } | null)?.error?.message;
  return typeof message === "string" ? message : undefined;
}

/**
 * Creates a `WarehouseClient` that calls the warehouse service over HTTP.
 * @param options - Base URL, timeout, and optional `fetch`.
 */
export function createHttpWarehouseClient(options: HttpWarehouseClientOptions): WarehouseClient {
  const fetchFn: FetchFn = options.fetchFn ?? ((input, init) => fetch(input, init));
  const base = options.baseUrl;
  /** Builds the no-response error. */
  const noResponse = (): HttpError => unavailable("no response");

  return {
    async ping() {
      try {
        return (await getJson(fetchFn, `${base}/warehouse/health`, options.timeoutMs, noResponse)).status === 200;
      } catch {
        return false;
      }
    },

    async describe(connectionId) {
      const { status, body } = await getJson(fetchFn, `${base}/warehouse/description/${encodeURIComponent(connectionId)}`, options.timeoutMs, noResponse);
      if (status === 404) return null;
      const schemas = (body as { schemas?: unknown } | null)?.schemas;
      if (status !== 200 || !Array.isArray(schemas)) throw unavailable(errorMessage(body) ?? `unexpected response (${String(status)})`);
      return body as WarehouseDescription;
    },

    async sample(connectionId, schema, table, rows) {
      const { status, body } = await postJson(
        fetchFn,
        `${base}/warehouse/data`,
        { warehouseConnectionId: connectionId, schema, table, sampleLimit: rows },
        options.timeoutMs,
        noResponse,
      );
      if (status === 404) return null;
      const sampleRows = (body as { rows?: unknown } | null)?.rows;
      if (status !== 200 || !Array.isArray(sampleRows)) throw unavailable(errorMessage(body) ?? `unexpected response (${String(status)})`);
      return sampleRows as SampleRow[];
    },

    async check(connectionId, queries, trialRows) {
      const { status, body } = await postJson(
        fetchFn,
        `${base}/warehouse/virtual/check`,
        { warehouseConnectionId: connectionId, queries, trialRows },
        options.timeoutMs,
        noResponse,
      );
      const results = (body as { results?: unknown } | null)?.results;
      if (status !== 200 || !Array.isArray(results)) throw unavailable(errorMessage(body) ?? `unexpected response (${String(status)})`);
      return results as CheckResult[];
    },
  };
}

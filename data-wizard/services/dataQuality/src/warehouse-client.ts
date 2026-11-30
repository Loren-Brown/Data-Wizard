/**
 * Client for the warehouse service (`data-wizard/services/warehouse`). Used to
 * check that a table or column exists and to list a table's columns.
 */
import { HttpError } from "./http.ts";
import type { WarehouseDescription } from "./types.ts";
import { getJson, type FetchFn } from "./upstream.ts";

/** What the data quality service needs from the warehouse service. */
export interface WarehouseClient {
  /** True when the warehouse service answers its health check. Never rejects. */
  ping(): Promise<boolean>;
  /**
   * Describes every readable schema, table, and column of a warehouse.
   * @param connectionId - Warehouse connection UUID.
   * @returns The description, or `null` when the connection does not exist (404).
   * @throws {HttpError} `502` with the warehouse service's message when it fails.
   */
  describe(connectionId: string): Promise<WarehouseDescription | null>;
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
 * @param detail - Short reason, safe to show to the model and callers.
 */
function unavailable(detail: string): HttpError {
  return new HttpError(502, "warehouse_service_unavailable", `Warehouse service unavailable: ${detail}`);
}

/**
 * Reads `error.message` from a warehouse service error body.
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

  /**
   * GETs a warehouse service path.
   * @param path - Path starting with `/`, already URL-encoded.
   */
  const get = (path: string) =>
    getJson(fetchFn, `${options.baseUrl}${path}`, options.timeoutMs, () => unavailable("no response"));

  return {
    async ping() {
      try {
        return (await get("/warehouse/health")).status === 200;
      } catch {
        return false;
      }
    },

    async describe(connectionId) {
      const { status, body } = await get(`/warehouse/description/${encodeURIComponent(connectionId)}`);
      if (status === 404) return null;
      const schemas = (body as { schemas?: unknown } | null)?.schemas;
      if (status !== 200 || !Array.isArray(schemas)) {
        throw unavailable(errorMessage(body) ?? `unexpected response (${String(status)})`);
      }
      return body as WarehouseDescription;
    },
  };
}

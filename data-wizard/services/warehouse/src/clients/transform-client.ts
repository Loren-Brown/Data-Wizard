/**
 * Client for the transform service: the current virtual tables of a
 * connection, used when a request asks for `view=virtual`. The warehouse
 * service never reads the transform tables itself.
 */
import { HttpError } from "../http.ts";
import type { VirtualTable } from "../types.ts";

/** What the warehouse service needs from the transform service. */
export interface TransformClient {
  /**
   * Lists the connection's current virtual tables (applied versions plus the draft).
   * @param connectionId - Warehouse connection UUID.
   * @returns The tables; an empty list when there are none.
   * @throws {HttpError} `502 transform_service_unavailable` when the call fails or the reply is malformed.
   */
  getVirtual(connectionId: string): Promise<VirtualTable[]>;
}

/** Options for {@link createHttpTransformClient}. */
export interface HttpTransformClientOptions {
  /** Base URL without a trailing slash, e.g. `http://127.0.0.1:4005`. */
  baseUrl: string;
  /** Timeout for each call. */
  timeoutMs: number;
  /** `fetch` to use; tests inject a stub. Defaults to the global `fetch`. */
  fetchFn?: (input: string, init?: RequestInit) => Promise<Response>;
}

/**
 * Builds the `502 transform_service_unavailable` error.
 * @param detail - Short reason.
 */
function unavailable(detail: string): HttpError {
  return new HttpError(502, "transform_service_unavailable", `Transform service unavailable: ${detail}`);
}

/**
 * True when a value has the fields the warehouse service relies on.
 * @param value - One entry of `tables`.
 */
function isVirtualTable(value: unknown): value is VirtualTable {
  if (typeof value !== "object" || value === null) return false;
  const record = value as Record<string, unknown>;
  return (
    typeof record.schema === "string" &&
    typeof record.name === "string" &&
    (typeof record.virtualOf === "string" || record.virtualOf === null) &&
    typeof record.compiledSql === "string" &&
    Array.isArray(record.columns) &&
    Array.isArray(record.primaryKey) &&
    (record.origin === "applied" || record.origin === "draft")
  );
}

/**
 * Creates a TransformClient that calls the transform service over HTTP.
 * @param options - Base URL, timeout, and optional `fetch`.
 */
export function createHttpTransformClient(options: HttpTransformClientOptions): TransformClient {
  const fetchFn = options.fetchFn ?? ((input: string, init?: RequestInit) => fetch(input, init));

  return {
    async getVirtual(connectionId) {
      let response: Response;
      try {
        response = await fetchFn(`${options.baseUrl}/transform/virtual/${encodeURIComponent(connectionId)}`, {
          signal: AbortSignal.timeout(options.timeoutMs),
        });
      } catch {
        throw unavailable("no response");
      }
      let body: unknown;
      try {
        body = await response.json();
      } catch {
        body = null;
      }
      const tables = (body as { tables?: unknown } | null)?.tables;
      if (response.status !== 200 || !Array.isArray(tables) || !tables.every(isVirtualTable)) {
        throw unavailable(`unexpected response (${String(response.status)})`);
      }
      return tables;
    },
  };
}

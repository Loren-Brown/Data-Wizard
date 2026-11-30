/**
 * DataQualityClient that calls the data quality service over HTTP
 * (`data-wizard/services/dataQuality`, contract in its `openapi.yaml`).
 * Evaluate calls wait for the result: no client-side timeout is applied
 * (the service gives up after its own timeout, 120 s by default).
 */
import { DataQualityServiceError } from "./errors.ts";
import type {
  ColumnQuality,
  DataQualityClient,
  DataQualityServiceHealth,
  EvaluationResult,
  QualityDependencyState,
} from "./types.ts";

/** Minimal `fetch` signature, so tests can inject a stub. */
export type FetchLike = (input: string, init?: RequestInit) => Promise<Response>;

/** Health when the service can't be reached or answers unexpectedly. */
const UNAVAILABLE: DataQualityServiceHealth = {
  status: "unavailable",
  database: "unknown",
  usersService: "unknown",
  warehouseService: "unknown",
  agentService: "unknown",
};

/**
 * Checks a dependency state.
 * @param value - Raw value.
 */
const isState = (value: unknown): value is QualityDependencyState =>
  value === "ok" || value === "unreachable" || value === "unknown";

/**
 * Creates the HTTP DataQualityClient.
 * @param baseUrl - Service base URL, e.g. `http://localhost:4004`.
 * @param fetchImpl - Fetch implementation; defaults to the global `fetch`.
 */
export function createHttpDataQualityClient(baseUrl: string, fetchImpl: FetchLike = fetch): DataQualityClient {
  const base = baseUrl.replace(/\/+$/, "");

  /**
   * Sends a request and returns the parsed JSON body of a 200 reply.
   * @param method - HTTP method.
   * @param path - Path and query under the base URL.
   * @param body - Value to send as JSON.
   * @throws {DataQualityServiceError} For network failures and non-200 replies.
   */
  async function send(method: string, path: string, body?: unknown): Promise<unknown> {
    const init: RequestInit = { method };
    if (body !== undefined) {
      init.body = JSON.stringify(body);
      init.headers = { "Content-Type": "application/json" };
    }
    let response: Response;
    try {
      response = await fetchImpl(`${base}${path}`, init);
    } catch (error) {
      throw new DataQualityServiceError(0, "network_error", `Data quality service unreachable: ${String(error)}`);
    }
    const text = await response.text();
    let parsed: unknown;
    try {
      parsed = text === "" ? null : (JSON.parse(text) as unknown);
    } catch {
      parsed = null;
    }
    if (response.status === 200) return parsed;
    const error = (parsed as { error?: { code?: string; message?: string } } | null)?.error;
    throw new DataQualityServiceError(
      response.status,
      error?.code ?? "unexpected_status",
      error?.message ?? `Data quality service returned ${String(response.status)}`,
    );
  }

  return {
    async checkHealth() {
      try {
        const response = await fetchImpl(`${base}/data-quality/health`);
        if (response.status !== 200 && response.status !== 503) return UNAVAILABLE;
        const body = (await response.json()) as Partial<Record<keyof DataQualityServiceHealth, unknown>> | null;
        if (
          (body?.status === "ok" || body?.status === "unavailable") &&
          isState(body.database) &&
          isState(body.usersService) &&
          isState(body.warehouseService) &&
          isState(body.agentService)
        ) {
          return {
            status: body.status,
            database: body.database,
            usersService: body.usersService,
            warehouseService: body.warehouseService,
            agentService: body.agentService,
          };
        }
      } catch {
        // Unreachable or not JSON: fall through to "unavailable".
      }
      return UNAVAILABLE;
    },

    async evaluateTable(target) {
      return (await send("POST", "/data-quality/evaluate/table", target)) as EvaluationResult;
    },

    async evaluateColumn(target) {
      return (await send("POST", "/data-quality/evaluate/column", target)) as EvaluationResult;
    },

    async getResults(target) {
      const query = new URLSearchParams({ schema: target.schema, table: target.table });
      const body = (await send(
        "GET",
        `/data-quality/results/${encodeURIComponent(target.warehouseConnectionId)}?${query.toString()}`,
      )) as { columns: ColumnQuality[] };
      return body.columns;
    },
  };
}

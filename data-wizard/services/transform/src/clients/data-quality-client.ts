/**
 * Client for the data quality service: the active issues of a table, which a
 * fix is asked to address. Data quality never checks virtual tables.
 */
import { HttpError } from "../http.ts";
import type { ColumnIssues, QualityIssue } from "../types.ts";
import { getJson, type FetchFn } from "./upstream.ts";

/** What the transform service needs from the data quality service. */
export interface DataQualityClient {
  /** True when the data quality service answers its health check. Never rejects. */
  ping(): Promise<boolean>;
  /**
   * Lists a table's columns that have active issues, with those issues.
   * @param connectionId - Warehouse connection UUID.
   * @param schema - Schema name.
   * @param table - Table name.
   * @throws {HttpError} `502 data_quality_service_unavailable`.
   */
  activeIssues(connectionId: string, schema: string, table: string): Promise<ColumnIssues[]>;
}

/** Options for {@link createHttpDataQualityClient}. */
export interface HttpDataQualityClientOptions {
  /** Base URL without a trailing slash, e.g. `http://127.0.0.1:4004`. */
  baseUrl: string;
  /** Timeout for each call. */
  timeoutMs: number;
  /** `fetch` to use; tests inject a stub. Defaults to the global `fetch`. */
  fetchFn?: FetchFn;
}

/** One column of the data quality results response (only the fields used here). */
interface ResultColumn {
  column: string;
  issues: (QualityIssue & { status?: string })[];
}

/**
 * Builds the error for a failed data quality service call.
 * @param detail - Short reason.
 */
function unavailable(detail: string): HttpError {
  return new HttpError(502, "data_quality_service_unavailable", `Data quality service unavailable: ${detail}`);
}

/**
 * Creates a `DataQualityClient` that calls the data quality service over HTTP.
 * @param options - Base URL, timeout, and optional `fetch`.
 */
export function createHttpDataQualityClient(options: HttpDataQualityClientOptions): DataQualityClient {
  const fetchFn: FetchFn = options.fetchFn ?? ((input, init) => fetch(input, init));
  /** Builds the no-response error. */
  const noResponse = (): HttpError => unavailable("no response");

  return {
    async ping() {
      try {
        return (await getJson(fetchFn, `${options.baseUrl}/data-quality/health`, options.timeoutMs, noResponse)).status === 200;
      } catch {
        return false;
      }
    },

    async activeIssues(connectionId, schema, table) {
      const query = new URLSearchParams({ schema, table });
      const { status, body } = await getJson(
        fetchFn,
        `${options.baseUrl}/data-quality/results/${encodeURIComponent(connectionId)}?${query.toString()}`,
        options.timeoutMs,
        noResponse,
      );
      const columns = (body as { columns?: unknown } | null)?.columns;
      if (status !== 200 || !Array.isArray(columns)) throw unavailable(`unexpected response (${String(status)})`);
      // Only active issues count (the results also list hidden and resolved ones).
      return (columns as ResultColumn[])
        .map((entry) => ({
          column: entry.column,
          issues: entry.issues
            .filter((issue) => issue.status === undefined || issue.status === "active")
            .map(({ issueId, name, description, weight, attributes }) => ({ issueId, name, description, weight, attributes })),
        }))
        .filter((entry) => entry.issues.length > 0);
    },
  };
}

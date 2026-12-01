/**
 * WarehouseClient that calls the warehouse service over HTTP
 * (`data-wizard/services/warehouse`, contract in its `openapi.yaml`).
 */
import type {
  DataSample,
  SampleRequest,
  Warehouse,
  WarehouseClient,
  WarehouseDescription,
  WarehouseServiceHealth,
} from "./types.ts";

/** Raised for any failed call. */
export class WarehouseServiceError extends Error {
  /**
   * @param status - HTTP status, or `0` when the service could not be reached.
   * @param code - The service's error code (e.g. `warehouse_unavailable`), or `network_error`.
   * @param message - Human-readable message, safe to show.
   * @param field - For validation errors, the field that failed.
   */
  constructor(
    readonly status: number,
    readonly code: string,
    message: string,
    readonly field?: string,
  ) {
    super(message);
    this.name = "WarehouseServiceError";
  }
}

/** The `fetch` signature this client needs (injectable for tests). */
export type FetchLike = (input: string, init?: RequestInit) => Promise<Response>;

/** A completed HTTP exchange. */
interface Reply {
  status: number;
  body: unknown;
}

/** Error body shape returned by the service. */
interface ErrorBody {
  error?: { code?: string; message?: string; field?: string };
}

/**
 * Creates the HTTP WarehouseClient.
 * @param baseUrl - Warehouse service base URL, e.g. `http://localhost:4002`.
 * @param fetchImpl - Fetch implementation; defaults to the global `fetch`.
 */
export function createHttpWarehouseClient(baseUrl: string, fetchImpl: FetchLike = fetch): WarehouseClient {
  const base = baseUrl.replace(/\/+$/, "");

  /**
   * Sends a request and parses the JSON reply.
   * @param method - HTTP method.
   * @param path - Path under the base URL.
   * @param body - Value to send as JSON.
   * @throws {WarehouseServiceError} `network_error` when the service is unreachable.
   */
  async function send(method: string, path: string, body?: unknown): Promise<Reply> {
    const init: RequestInit = { method };
    if (body !== undefined) {
      init.body = JSON.stringify(body);
      init.headers = { "Content-Type": "application/json" };
    }
    let response: Response;
    try {
      response = await fetchImpl(`${base}${path}`, init);
    } catch (error) {
      throw new WarehouseServiceError(0, "network_error", `Warehouse service unreachable: ${String(error)}`);
    }
    const text = await response.text();
    let parsed: unknown = null;
    if (text !== "") {
      try {
        parsed = JSON.parse(text) as unknown;
      } catch {
        parsed = null;
      }
    }
    return { status: response.status, body: parsed };
  }

  /**
   * Returns the body of a `200` reply, otherwise throws the service's error.
   * @param reply - The reply.
   * @throws {WarehouseServiceError} For any non-200 status.
   */
  function expectOk(reply: Reply): unknown {
    if (reply.status === 200) return reply.body;
    const error = (reply.body as ErrorBody | null)?.error;
    throw new WarehouseServiceError(
      reply.status,
      error?.code ?? "unexpected_status",
      error?.message ?? `Warehouse service returned ${String(reply.status)}`,
      error?.field,
    );
  }

  return {
    async checkHealth(): Promise<WarehouseServiceHealth> {
      try {
        const reply = await send("GET", "/warehouse/health");
        const health = reply.body as Partial<WarehouseServiceHealth> | null;
        if ((reply.status === 200 || reply.status === 503) && health?.status && health.usersService) {
          return { status: health.status, usersService: health.usersService };
        }
      } catch {
        // Unreachable: fall through to "unavailable".
      }
      return { status: "unavailable", usersService: "unknown" };
    },

    async listWarehouses(userId) {
      const body = expectOk(await send("GET", `/warehouse/${encodeURIComponent(userId)}`));
      return (body as { warehouses: Warehouse[] }).warehouses;
    },

    async describeWarehouse(warehouseConnectionId, view = "original") {
      const query = view === "virtual" ? "?view=virtual" : "";
      const path = `/warehouse/description/${encodeURIComponent(warehouseConnectionId)}${query}`;
      return expectOk(await send("GET", path)) as WarehouseDescription;
    },

    async sampleData(request: SampleRequest) {
      return expectOk(await send("POST", "/warehouse/data", request)) as DataSample;
    },
  };
}

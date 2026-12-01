/**
 * TransformClient that calls the transform service over HTTP
 * (`data-wizard/services/transform`, contract in its `openapi.yaml`). Fix
 * calls wait for the agent: no client-side timeout is applied (the service
 * gives up after its own timeout, 180 s by default).
 */
import { TransformServiceError } from "./errors.ts";
import type { ChangeHistory, ChangeSet, TransformClient, TransformDependencyState, TransformServiceHealth } from "./types.ts";

/** Minimal `fetch` signature, so tests can inject a stub. */
export type FetchLike = (input: string, init?: RequestInit) => Promise<Response>;

/** Health when the service can't be reached or answers unexpectedly. */
const UNAVAILABLE: TransformServiceHealth = {
  status: "unavailable",
  database: "unknown",
  usersService: "unknown",
  warehouseService: "unknown",
  dataQualityService: "unknown",
  agentService: "unknown",
};

/** The dependency fields of the health body. */
const DEPENDENCIES = ["database", "usersService", "warehouseService", "dataQualityService", "agentService"] as const;

/**
 * Checks a dependency state.
 * @param value - Raw value.
 */
const isState = (value: unknown): value is TransformDependencyState => value === "ok" || value === "unreachable" || value === "unknown";

/**
 * Reads the file name from a `Content-Disposition` header.
 * @param header - Header value, or `null`.
 * @param fallback - Name to use when there is none.
 */
function fileNameOf(header: string | null, fallback: string): string {
  return /filename="([^"]+)"/.exec(header ?? "")?.[1] ?? fallback;
}

/**
 * Creates the HTTP TransformClient.
 * @param baseUrl - Service base URL, e.g. `http://localhost:4005`.
 * @param fetchImpl - Fetch implementation; defaults to the global `fetch`.
 */
export function createHttpTransformClient(baseUrl: string, fetchImpl: FetchLike = fetch): TransformClient {
  const base = baseUrl.replace(/\/+$/, "");

  /**
   * Sends a request and returns the response when its status is expected.
   * @param method - HTTP method.
   * @param path - Path and query under the base URL.
   * @param body - Value to send as JSON.
   * @throws {TransformServiceError} For network failures and other statuses.
   */
  async function send(method: string, path: string, body?: unknown): Promise<Response> {
    const init: RequestInit = { method };
    if (body !== undefined) {
      init.body = JSON.stringify(body);
      init.headers = { "Content-Type": "application/json" };
    }
    let response: Response;
    try {
      response = await fetchImpl(`${base}${path}`, init);
    } catch (error) {
      throw new TransformServiceError(0, "network_error", `Transform service unreachable: ${String(error)}`);
    }
    if (response.status >= 200 && response.status < 300) return response;
    let parsed: unknown = null;
    try {
      parsed = (await response.json()) as unknown;
    } catch {
      // Not JSON: use the generic message below.
    }
    const error = (parsed as { error?: { code?: string; message?: string } } | null)?.error;
    throw new TransformServiceError(
      response.status,
      error?.code ?? "unexpected_status",
      error?.message ?? `Transform service returned ${String(response.status)}`,
    );
  }

  /**
   * Sends a request and parses the JSON reply.
   * @param method - HTTP method.
   * @param path - Path under the base URL.
   * @param body - Value to send as JSON.
   */
  async function json<T>(method: string, path: string, body?: unknown): Promise<T> {
    return (await (await send(method, path, body)).json()) as T;
  }

  /**
   * Path of a connection's change history.
   * @param id - Connection id.
   */
  const changes = (id: string): string => `/transform/changes/${encodeURIComponent(id)}`;

  return {
    async checkHealth() {
      try {
        const response = await fetchImpl(`${base}/transform/health`);
        if (response.status !== 200 && response.status !== 503) return UNAVAILABLE;
        const body = (await response.json()) as Record<string, unknown> | null;
        if ((body?.status === "ok" || body?.status === "unavailable") && DEPENDENCIES.every((key) => isState(body[key]))) {
          return body as unknown as TransformServiceHealth;
        }
      } catch {
        // Unreachable or not JSON: fall through to "unavailable".
      }
      return UNAVAILABLE;
    },

    fix(target) {
      return json<ChangeSet>("POST", "/transform/fix", target);
    },

    getChanges(id) {
      return json<ChangeHistory>("GET", changes(id));
    },

    approve(id) {
      return json<ChangeSet>("POST", `${changes(id)}/approve`);
    },

    async rollback(id) {
      return (await json<{ rolledBack: ChangeSet }>("POST", `${changes(id)}/rollback`)).rolledBack;
    },

    async reset(id) {
      await send("DELETE", changes(id));
    },

    async exportTransforms(id, format) {
      const response = await send("GET", `/transform/export/${encodeURIComponent(id)}?format=${format}`);
      const fallback = format === "sql" ? "data-wizard-transforms.sql" : "data_wizard_transforms.tar.gz";
      return { fileName: fileNameOf(response.headers.get("Content-Disposition"), fallback), content: await response.blob() };
    },
  };
}

/**
 * AgentClient that calls the agent service over HTTP
 * (`data-wizard/services/agent`, contract in its `openapi.yaml`).
 */
import type { AgentClient, AgentDependencyState, AgentServiceHealth } from "./types.ts";

/** Minimal `fetch` signature, so tests can inject a stub. */
export type FetchLike = (input: string, init?: RequestInit) => Promise<Response>;

/** Result when the service can't be reached or answers unexpectedly. */
const UNAVAILABLE: AgentServiceHealth = { status: "unavailable", usersService: "unknown", warehouseService: "unknown" };

/**
 * Checks a dependency state from the service.
 * @param value - Raw value.
 */
function isState(value: unknown): value is AgentDependencyState {
  return value === "ok" || value === "unreachable" || value === "unknown";
}

/**
 * Creates the HTTP AgentClient.
 * @param baseUrl - Agent service base URL, e.g. `http://localhost:4003`.
 * @param fetchImpl - Fetch implementation; defaults to the global `fetch`.
 */
export function createHttpAgentClient(baseUrl: string, fetchImpl: FetchLike = fetch): AgentClient {
  const base = baseUrl.replace(/\/+$/, "");

  return {
    async checkHealth() {
      try {
        const response = await fetchImpl(`${base}/agent/health`);
        if (response.status !== 200 && response.status !== 503) return UNAVAILABLE;
        const body = (await response.json()) as Partial<Record<keyof AgentServiceHealth, unknown>> | null;
        const status = body?.status;
        if ((status === "ok" || status === "unavailable") && isState(body?.usersService) && isState(body.warehouseService)) {
          return { status, usersService: body.usersService, warehouseService: body.warehouseService };
        }
      } catch {
        // Unreachable or not JSON: fall through to "unavailable".
      }
      return UNAVAILABLE;
    },
  };
}

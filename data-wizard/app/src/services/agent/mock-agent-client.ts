/**
 * In-memory AgentClient, used by tests and when PUBLIC_USE_MOCK_SERVICES=true.
 * Reports the agent service as healthy.
 */
import type { AgentClient } from "./types.ts";

/** Creates a mock agent client. */
export function createMockAgentClient(): AgentClient {
  return {
    checkHealth() {
      return Promise.resolve({ status: "ok", usersService: "ok", warehouseService: "ok" });
    },
  };
}

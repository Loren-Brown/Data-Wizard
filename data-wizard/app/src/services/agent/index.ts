/**
 * Agent service integration entry point: picks the mock or HTTP client.
 */
import type { AppConfig } from "../../config.ts";
import { createHttpAgentClient } from "./http-agent-client.ts";
import { createMockAgentClient } from "./mock-agent-client.ts";
import type { AgentClient } from "./types.ts";

export type * from "./types.ts";

/**
 * Builds the AgentClient selected by configuration.
 * @param config - App configuration.
 * @returns The mock client when mocks are enabled, otherwise the HTTP client.
 */
export function createAgentClient(config: AppConfig): AgentClient {
  return config.useMockServices ? createMockAgentClient() : createHttpAgentClient(config.agentServiceUrl);
}

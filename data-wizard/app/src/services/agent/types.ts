/**
 * Types for the agent service integration. They mirror the service's API
 * (`data-wizard/services/agent/openapi.yaml`). Only the health check is used
 * so far; chat comes in a later plan.
 */

/** State of one of the agent service's dependencies. */
export type AgentDependencyState = "ok" | "unreachable" | "unknown";

/** The agent service's health result. Never thrown: an unreachable service is `unavailable`. */
export interface AgentServiceHealth {
  status: "ok" | "unavailable";
  /** `unknown` when the agent service itself could not be reached. */
  usersService: AgentDependencyState;
  /** `unknown` when the agent service itself could not be reached. */
  warehouseService: AgentDependencyState;
}

/** Contract every agent service client implementation must satisfy. */
export interface AgentClient {
  /** Checks the service and the users and warehouse services behind it. Never rejects. */
  checkHealth(): Promise<AgentServiceHealth>;
}

/**
 * The backend services shown on the Status page. Add an entry here when a
 * new service exposes a health endpoint. Each entry adapts its client's own
 * health shape to the generic {@link ServiceHealth}.
 */
import type { ServiceClients } from "../ServicesContext.tsx";
import type { ServiceHealth } from "./types.ts";

/** A service the Status page checks. */
export interface MonitoredService {
  /** Stable id, also used to key the list. */
  key: string;
  /** Display name, e.g. "Users service". */
  name: string;
  /** One-line summary of what the service does. */
  description: string;
  /** Runs the health check. Must never reject (clients return `unavailable` instead). */
  check: (clients: ServiceClients) => Promise<ServiceHealth>;
}

/** Services in display order. */
export const MONITORED_SERVICES: readonly MonitoredService[] = [
  {
    key: "users",
    name: "Users service",
    description: "User lookup, UI preferences, and warehouse connections",
    check: async ({ userClient }) => {
      const health = await userClient.checkHealth();
      return { status: health.status, dependencies: [{ name: "Database", state: health.database }] };
    },
  },
  {
    key: "warehouse",
    name: "Warehouse service",
    description: "Lists, describes, and samples the user's warehouses",
    check: async ({ warehouseClient }) => {
      const health = await warehouseClient.checkHealth();
      return { status: health.status, dependencies: [{ name: "Users service", state: health.usersService }] };
    },
  },
  {
    key: "agent",
    name: "Agent service",
    description: "Gandolf, the data-readiness agent (chat, warehouse tools, models through OpenRouter)",
    check: async ({ agentClient }) => {
      const health = await agentClient.checkHealth();
      return {
        status: health.status,
        dependencies: [
          { name: "Users service", state: health.usersService },
          { name: "Warehouse service", state: health.warehouseService },
        ],
      };
    },
  },
  {
    key: "data-quality",
    name: "Data quality service",
    description: "Checks warehouse columns for data quality issues with the agent and stores the results",
    check: async ({ dataQualityClient }) => {
      const health = await dataQualityClient.checkHealth();
      return {
        status: health.status,
        dependencies: [
          { name: "Database", state: health.database },
          { name: "Users service", state: health.usersService },
          { name: "Warehouse service", state: health.warehouseService },
          { name: "Agent service", state: health.agentService },
        ],
      };
    },
  },
  {
    key: "transform",
    name: "Transform service",
    description: "Fixes data quality issues with virtual tables (drafts to approve or roll back) and exports them",
    check: async ({ transformClient }) => {
      const health = await transformClient.checkHealth();
      return {
        status: health.status,
        dependencies: [
          { name: "Database", state: health.database },
          { name: "Users service", state: health.usersService },
          { name: "Warehouse service", state: health.warehouseService },
          { name: "Data quality service", state: health.dataQualityService },
          { name: "Agent service", state: health.agentService },
        ],
      };
    },
  },
];

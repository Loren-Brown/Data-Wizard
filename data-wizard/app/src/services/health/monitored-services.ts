/**
 * The backend services shown on the Status page. Add an entry here when a
 * new service exposes a health endpoint.
 */
import type { ServiceClients } from "../ServicesContext.tsx";
import type { ServiceHealth } from "../user/types.ts";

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
    check: ({ userClient }) => userClient.checkHealth(),
  },
];

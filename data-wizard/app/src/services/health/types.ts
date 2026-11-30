/**
 * Service-agnostic health types used by the Status page. Each service client
 * reports its own health shape; `monitored-services.ts` adapts it to these.
 */

/** State of one thing a service depends on (a database, another service). */
export type DependencyState = "ok" | "unreachable" | "unknown";

/** One dependency and its state, e.g. `{ name: "Database", state: "ok" }`. */
export interface DependencyHealth {
  name: string;
  /** `unknown` when the service itself could not be reached. */
  state: DependencyState;
}

/** Result of one service's health check. Never thrown. */
export interface ServiceHealth {
  status: "ok" | "unavailable";
  /** Dependencies in display order. */
  dependencies: DependencyHealth[];
}

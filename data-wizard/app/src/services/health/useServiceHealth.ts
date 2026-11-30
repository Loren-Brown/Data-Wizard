/**
 * Polls every monitored service's health in the background and shows a
 * top-right toast whenever a service becomes unhealthy.
 */
import { useEffect, useRef, useState } from "react";
import { App } from "antd";
import { useServices } from "../ServicesContext.tsx";
import type { DependencyHealth, ServiceHealth } from "./types.ts";
import { MONITORED_SERVICES, type MonitoredService } from "./monitored-services.ts";

/** How often the Status page re-checks (developer decision; the app SPEC says 10 s). */
export const HEALTH_POLL_INTERVAL_MS = 5_000;

/** Current state of one service. */
export interface ServiceStatus {
  service: MonitoredService;
  /** `checking` until the first result arrives. */
  state: "checking" | ServiceHealth["status"];
  /** Dependencies from the last check, or `null` before the first. */
  dependencies: DependencyHealth[] | null;
  /** When the last check finished, or `null` before the first. */
  checkedAt: Date | null;
}

/**
 * Formats dependencies for a toast, e.g. "Database: unreachable. ".
 * @param dependencies - From the failed check.
 */
export function describeDependencies(dependencies: readonly DependencyHealth[]): string {
  return dependencies.map((dependency) => `${dependency.name}: ${dependency.state}. `).join("");
}

/** Initial state for every service. */
const initialStatuses = (): ServiceStatus[] =>
  MONITORED_SERVICES.map((service) => ({ service, state: "checking", dependencies: null, checkedAt: null }));

/**
 * Checks every service now and then every `intervalMs`, until unmounted.
 * Toasts when a service's state changes to `unavailable` (including on the
 * first check), but not again while it stays down.
 * @param intervalMs - Poll interval; defaults to {@link HEALTH_POLL_INTERVAL_MS}.
 * @returns One status per monitored service, in display order.
 */
export function useServiceHealth(intervalMs: number = HEALTH_POLL_INTERVAL_MS): ServiceStatus[] {
  const clients = useServices();
  const { notification } = App.useApp();
  const [statuses, setStatuses] = useState<ServiceStatus[]>(initialStatuses);
  // Last known state per service, read inside the polling closure.
  const previous = useRef(new Map<string, ServiceStatus["state"]>());

  useEffect(() => {
    let cancelled = false;
    let inFlight = false;

    /** Runs one round of checks; skipped if the previous round is still running. */
    const checkAll = async (): Promise<void> => {
      if (inFlight) return;
      inFlight = true;
      try {
        const results = await Promise.all(
          MONITORED_SERVICES.map(async (service) => ({ service, health: await service.check(clients) })),
        );
        if (cancelled) return;
        const checkedAt = new Date();
        for (const { service, health } of results) {
          const before = previous.current.get(service.key);
          if (health.status === "unavailable" && before !== "unavailable") {
            notification.error({
              title: `${service.name} is unavailable`,
              description: `${describeDependencies(health.dependencies)}Checking again every ${String(Math.round(intervalMs / 1000))} seconds.`,
              placement: "topRight",
            });
          }
          previous.current.set(service.key, health.status);
        }
        setStatuses(
          results.map(({ service, health }) => ({
            service,
            state: health.status,
            dependencies: health.dependencies,
            checkedAt,
          })),
        );
      } finally {
        inFlight = false;
      }
    };

    void checkAll();
    const timer = setInterval(() => void checkAll(), intervalMs);
    return () => {
      cancelled = true;
      clearInterval(timer);
    };
  }, [clients, notification, intervalMs]);

  return statuses;
}

import { createServiceApp, trinoCheck } from "@data-wizard/service-common";
import type { TrinoServiceConfig } from "./config";

export const createApp = (config: TrinoServiceConfig) =>
  createServiceApp("trino", { checks: { trino: trinoCheck(config.TRINO_URL) } });

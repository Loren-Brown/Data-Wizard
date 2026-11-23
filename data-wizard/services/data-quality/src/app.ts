import { createServiceApp, trinoCheck } from "@data-wizard/service-common";
import type { DataQualityConfig } from "./config";

export const createApp = (config: DataQualityConfig) =>
  createServiceApp("data-quality", { checks: { trino: trinoCheck(config.TRINO_URL) } });

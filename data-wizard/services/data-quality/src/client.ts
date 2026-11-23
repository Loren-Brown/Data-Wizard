import { BasicAuth, Trino } from "trino-client";
import type { DataQualityConfig } from "./config";

export const createTrinoClient = (config: DataQualityConfig): Trino =>
  Trino.create({
    server: config.TRINO_URL,
    catalog: config.TRINO_CATALOG,
    auth: new BasicAuth(config.TRINO_USER),
  });

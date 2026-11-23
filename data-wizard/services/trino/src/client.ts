import { BasicAuth, Trino } from "trino-client";
import type { TrinoServiceConfig } from "./config";

export const createTrinoClient = (config: TrinoServiceConfig): Trino =>
  Trino.create({
    server: config.TRINO_URL,
    catalog: config.TRINO_CATALOG,
    schema: config.TRINO_SCHEMA,
    auth: new BasicAuth(config.TRINO_USER),
  });

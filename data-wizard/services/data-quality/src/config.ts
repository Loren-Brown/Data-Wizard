import { parseConfig } from "@data-wizard/service-common";
import { z } from "zod";

const schema = z.object({
  TRINO_URL: z.string().url().default("http://localhost:8080"),
  TRINO_USER: z.string().default("data-wizard"),
  TRINO_CATALOG: z.string().default("warehouse"),
});

export const loadConfig = (env: Record<string, string | undefined> = process.env) =>
  parseConfig(schema, 4005, env);

export type DataQualityConfig = ReturnType<typeof loadConfig>;

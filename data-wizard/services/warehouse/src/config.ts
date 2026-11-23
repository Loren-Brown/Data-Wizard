import { parseConfig } from "@data-wizard/service-common";
import { z } from "zod";

const schema = z.object({
  PGHOST: z.string().default("localhost"),
  PGPORT: z.coerce.number().int().default(5432),
  PGDATABASE: z.string().default("warehouse"),
  PGUSER: z.string().default("warehouse_svc"),
  PGPASSWORD: z.string().default("warehouse_svc"),
});

export const loadConfig = (env: Record<string, string | undefined> = process.env) =>
  parseConfig(schema, 4004, env);

export type WarehouseConfig = ReturnType<typeof loadConfig>;

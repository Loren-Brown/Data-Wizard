import { parseConfig } from "@data-wizard/service-common";
import { z } from "zod";

const schema = z.object({
  SESSION_TTL_MINUTES: z.coerce.number().int().positive().default(60),
  PGHOST: z.string().default("localhost"),
  PGPORT: z.coerce.number().int().default(5432),
  PGDATABASE: z.string().default("users"),
  PGUSER: z.string().default("users_svc"),
  PGPASSWORD: z.string().default("users_svc"),
});

export const loadConfig = (env: Record<string, string | undefined> = process.env) =>
  parseConfig(schema, 4003, env);

export type UserConfig = ReturnType<typeof loadConfig>;

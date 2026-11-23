import pg from "pg";
import type { UserConfig } from "./config";

export const createPool = (config: UserConfig): pg.Pool =>
  new pg.Pool({
    host: config.PGHOST,
    port: config.PGPORT,
    database: config.PGDATABASE,
    user: config.PGUSER,
    password: config.PGPASSWORD,
    connectionTimeoutMillis: 2000,
  });

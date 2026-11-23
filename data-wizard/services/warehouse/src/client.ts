import pg from "pg";
import type { WarehouseConfig } from "./config";

export const createPool = (config: WarehouseConfig): pg.Pool =>
  new pg.Pool({
    host: config.PGHOST,
    port: config.PGPORT,
    database: config.PGDATABASE,
    user: config.PGUSER,
    password: config.PGPASSWORD,
    connectionTimeoutMillis: 2000,
  });

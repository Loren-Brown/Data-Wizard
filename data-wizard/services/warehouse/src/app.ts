import { createServiceApp } from "@data-wizard/service-common";
import { createPool } from "./client";
import type { WarehouseConfig } from "./config";
import { registerWarehouseRoutes, type Query } from "./routes";

export interface WarehouseDeps {
  query: Query;
}

function poolQuery(config: WarehouseConfig): Query {
  const pool = createPool(config);
  return (sql) => pool.query(sql);
}

export function createApp(config: WarehouseConfig, deps?: WarehouseDeps) {
  const query = deps?.query ?? poolQuery(config);
  return createServiceApp("warehouse", {
    checks: { postgres: () => query("SELECT 1") },
    configure: (app) => registerWarehouseRoutes(app, query),
  });
}

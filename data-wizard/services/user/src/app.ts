import { createServiceApp } from "@data-wizard/service-common";
import { createPool } from "./client";
import type { UserConfig } from "./config";
import { registerUserRoutes, type Query } from "./routes";

export interface UserDeps {
  query: Query;
}

function poolQuery(config: UserConfig): Query {
  const pool = createPool(config);
  return (sql, params) => pool.query(sql, params);
}

export function createApp(config: UserConfig, deps?: UserDeps) {
  const query = deps?.query ?? poolQuery(config);
  return createServiceApp("user", {
    checks: { postgres: () => query("SELECT 1") },
    configure: (app) => registerUserRoutes(app, query),
  });
}

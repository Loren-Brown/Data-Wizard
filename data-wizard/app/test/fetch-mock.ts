import { mock } from "bun:test";

export type RouteHandler = (init?: RequestInit) => Response | Promise<Response>;

export const json = (body: unknown, status = 200) =>
  new Response(JSON.stringify(body), { status, headers: { "Content-Type": "application/json" } });

/** Replace global fetch with a router keyed by URL path, or by `METHOD path`. */
export function mockFetch(routes: Record<string, RouteHandler>) {
  const fn = mock(async (input: RequestInfo | URL, init?: RequestInit) => {
    const url = typeof input === "string" ? input : input instanceof URL ? input.href : input.url;
    const path = url.replace(/^https?:\/\/[^/]+/, "");
    const method = (init?.method ?? "GET").toUpperCase();
    const handler = routes[`${method} ${path}`] ?? routes[path];
    if (!handler) throw new TypeError(`Failed to fetch ${method} ${path}`);
    return handler(init);
  });
  globalThis.fetch = fn as unknown as typeof fetch;
  return fn;
}

export const LOREN = {
  firstName: "Loren",
  lastName: "Brown",
  email: "loren.brown@realfakedomain.com",
  darkMode: true,
  devMode: true,
};

export const SESSION_EMAIL_KEY = "dw.session.email";

export const WAREHOUSE_LIST = [
  { id: "local-postgres", name: "Local Postgres (Mock Warehouse)", type: "postgres" },
  { id: "snowflake-prod", name: "Snowflake (Production)", type: "snowflake" },
  { id: "bigquery-analytics", name: "BigQuery (Analytics)", type: "bigquery" },
  { id: "redshift-legacy", name: "Redshift (Legacy)", type: "redshift" },
];

export const SCHEMAS = [
  { schema: "raw_employee", tables: [{ name: "messy_employee_dataset", type: "BASE TABLE" }] },
  { schema: "raw_movielens", tables: [{ name: "movies", type: "BASE TABLE" }] },
];

export const userRoutes = (user = LOREN): Record<string, RouteHandler> => {
  let darkMode = user.darkMode;
  let devMode = user.devMode;
  const current = () => ({ ...user, darkMode, devMode });
  const prefs = () => ({ darkMode, devMode });
  const prefsPath = `/api/user/users/${encodeURIComponent(user.email)}/preferences`;
  return {
    [`/api/user/users/${encodeURIComponent(user.email)}`]: () => json(current()),
    [prefsPath]: () => json(prefs()),
    [`PUT ${prefsPath}`]: (init) => {
      const body = JSON.parse(String(init?.body ?? "{}")) as { darkMode?: boolean; devMode?: boolean };
      if (typeof body.darkMode !== "boolean" && typeof body.devMode !== "boolean") {
        return json({ error: 'Body must include {"darkMode": boolean} and/or {"devMode": boolean}' }, 400);
      }
      if (typeof body.darkMode === "boolean") darkMode = body.darkMode;
      if (typeof body.devMode === "boolean") devMode = body.devMode;
      return json(prefs());
    },
  };
};

export const healthyRoutes = (): Record<string, RouteHandler> => ({
  "/api/agent/health": () => json({ status: "ok", service: "agent", dependencies: {} }),
  "/api/trino/health": () => json({ status: "ok", service: "trino", dependencies: {} }),
  "/api/user/health": () => json({ status: "ok", service: "user", dependencies: { postgres: { status: "ok" } } }),
  "/api/warehouse/health": () => json({ status: "ok", service: "warehouse", dependencies: {} }),
  "/api/data-quality/health": () => json({ status: "ok", service: "data-quality", dependencies: {} }),
  "/api/warehouse/warehouses": () => json(WAREHOUSE_LIST),
  "/api/warehouse/warehouses/local-postgres/status": () =>
    json({ id: "local-postgres", status: "online", checkedAt: new Date().toISOString(), latencyMs: 3 }),
  "/api/warehouse/warehouses/local-postgres/schemas": () => json(SCHEMAS),
  "/api/warehouse/warehouses/snowflake-prod/status": () =>
    json({ id: "snowflake-prod", status: "offline", checkedAt: new Date().toISOString(), error: "Warehouse is not connected" }),
  "/api/warehouse/warehouses/snowflake-prod/schemas": () => json({ error: "Warehouse offline" }, 503),
  ...userRoutes(),
});

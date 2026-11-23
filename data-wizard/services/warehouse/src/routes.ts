import type { Express } from "@data-wizard/service-common";
import { WAREHOUSES, findWarehouse, toPublic } from "./warehouses";

export type Query = (sql: string) => Promise<{ rows: Record<string, unknown>[] }>;

export interface SchemaTables {
  schema: string;
  tables: { name: string; type: string }[];
}

const TABLES_SQL = `
  SELECT table_schema, table_name, table_type
  FROM information_schema.tables
  WHERE table_schema NOT IN ('pg_catalog', 'information_schema')
    AND table_schema NOT LIKE 'pg_toast%'`;

export function groupSchemas(rows: Record<string, unknown>[]): SchemaTables[] {
  const bySchema = new Map<string, SchemaTables["tables"]>();
  for (const row of rows) {
    const schema = String(row.table_schema);
    const tables = bySchema.get(schema) ?? [];
    tables.push({ name: String(row.table_name), type: String(row.table_type) });
    bySchema.set(schema, tables);
  }
  return [...bySchema.entries()]
    .sort(([a], [b]) => a.localeCompare(b))
    .map(([schema, tables]) => ({
      schema,
      tables: tables.sort((a, b) => a.name.localeCompare(b.name)),
    }));
}

const errorMessage = (err: unknown) => (err instanceof Error ? err.message : String(err));

export function registerWarehouseRoutes(app: Express, query: Query): void {
  app.get("/warehouses", (_req, res) => {
    res.json(WAREHOUSES.map(toPublic));
  });

  app.get("/warehouses/:id/status", async (req, res) => {
    const warehouse = findWarehouse(req.params.id);
    if (!warehouse) {
      res.status(404).json({ error: "Unknown warehouse" });
      return;
    }
    const checkedAt = new Date().toISOString();
    if (!warehouse.real) {
      res.json({ id: warehouse.id, status: "offline", checkedAt, error: "Warehouse is not connected" });
      return;
    }
    const started = performance.now();
    try {
      await query("SELECT 1");
      res.json({
        id: warehouse.id,
        status: "online",
        checkedAt,
        latencyMs: Math.round(performance.now() - started),
      });
    } catch (err) {
      res.json({ id: warehouse.id, status: "offline", checkedAt, error: errorMessage(err) });
    }
  });

  app.get("/warehouses/:id/schemas", async (req, res) => {
    const warehouse = findWarehouse(req.params.id);
    if (!warehouse) {
      res.status(404).json({ error: "Unknown warehouse" });
      return;
    }
    if (!warehouse.real) {
      res.status(503).json({ error: "Warehouse offline" });
      return;
    }
    try {
      res.json(groupSchemas((await query(TABLES_SQL)).rows));
    } catch {
      res.status(503).json({ error: "Warehouse offline" });
    }
  });
}

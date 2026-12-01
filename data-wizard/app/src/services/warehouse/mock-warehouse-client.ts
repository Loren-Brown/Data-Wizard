/**
 * In-memory WarehouseClient, used by tests and when PUBLIC_USE_MOCK_SERVICES=true.
 * It serves one small fixture warehouse (Loren's "Demo Warehouse", matching
 * the mock users client) and behaves like the service for unknown users,
 * connections, and tables.
 */
import { ANALYST_SEED, DEMO_CONNECTION_SEED, ENGINEER_SEED, LOREN_SEED } from "../user/mock-user-client.ts";
import { WarehouseServiceError } from "./http-warehouse-client.ts";
import type { DataSample, Warehouse, WarehouseClient, WarehouseDescription, WarehouseSchema, WarehouseTable } from "./types.ts";

/** A virtual table the mock serves in `view=virtual` (from the mock transform client). */
export interface MockVirtualTable {
  schema: string;
  /** Served name, `<table>_virtual`. */
  name: string;
  virtualOf: string | null;
  origin: "applied" | "draft";
  columns: { name: string; type: string }[];
  primaryKey: string[];
  rows: Record<string, unknown>[];
}

/**
 * Lays virtual tables over the demo schemas, like the warehouse service does.
 * @param schemas - Original schemas.
 * @param virtual - Virtual tables.
 */
function overlay(schemas: WarehouseSchema[], virtual: readonly MockVirtualTable[]): WarehouseSchema[] {
  const result = schemas.map((schema) => ({
    name: schema.name,
    tables: schema.tables.map((table): WarehouseTable => ({ ...table, origin: "original", virtualOf: null })),
  }));
  for (const table of virtual) {
    let schema = result.find((entry) => entry.name === table.schema);
    if (!schema) {
      schema = { name: table.schema, tables: [] };
      result.push(schema);
    }
    if (table.virtualOf !== null) schema.tables = schema.tables.filter((entry) => entry.name !== table.virtualOf);
    schema.tables.push({
      name: table.name,
      kind: "view",
      origin: table.origin === "draft" ? "draft" : "virtual",
      virtualOf: table.virtualOf,
      columns: table.columns.map((column) => ({ ...column, nullable: true, primaryKey: table.primaryKey.includes(column.name) })),
    });
    schema.tables.sort((a, b) => a.name.localeCompare(b.name));
  }
  return result;
}

/** Loren's demo warehouse, as listed. */
export const DEMO_WAREHOUSE: Warehouse = {
  warehouseConnectionId: DEMO_CONNECTION_SEED.id,
  name: DEMO_CONNECTION_SEED.name,
  environment: DEMO_CONNECTION_SEED.environment,
};

/** The fixture warehouse's schemas: one schema, two tables. */
export const DEMO_SCHEMAS: WarehouseSchema[] = [
  {
    name: "movie",
    tables: [
      {
        name: "movies",
        kind: "table",
        columns: [
          { name: "movie_id", type: "integer", nullable: false, primaryKey: true },
          { name: "title", type: "text", nullable: true, primaryKey: false },
          { name: "genres", type: "text", nullable: true, primaryKey: false },
        ],
      },
      {
        name: "ratings",
        kind: "table",
        columns: [
          { name: "user_id", type: "integer", nullable: true, primaryKey: false },
          { name: "movie_id", type: "integer", nullable: true, primaryKey: false },
          { name: "rating", type: "numeric", nullable: true, primaryKey: false },
        ],
      },
    ],
  },
];

/** Fixture rows per `schema.table`. */
export const DEMO_ROWS: Record<string, Record<string, unknown>[]> = {
  "movie.movies": [
    { movie_id: 1, title: "Toy Story (1995)", genres: "Adventure|Animation|Children" },
    { movie_id: 2, title: "Jumanji (1995)", genres: "Adventure|Children|Fantasy" },
    { movie_id: 3, title: "Grumpier Old Men (1995)", genres: null },
  ],
  "movie.ratings": [
    { user_id: 1, movie_id: 1, rating: "4.0" },
    { user_id: 1, movie_id: 3, rating: "4.5" },
  ],
};

/**
 * Creates a mock WarehouseClient.
 * @param warehousesByUser - Warehouses per user id. Defaults to Loren's demo
 *   warehouse and no warehouses for the other mock users. Every listed
 *   warehouse serves the same fixture schemas and rows.
 * @param virtualTablesFor - The virtual tables served with `view=virtual`
 *   (normally the mock transform client's); none by default.
 */
export function createMockWarehouseClient(
  warehousesByUser: ReadonlyMap<string, readonly Warehouse[]> = new Map([
    [LOREN_SEED.userId, [DEMO_WAREHOUSE]],
    [ANALYST_SEED.userId, []],
    [ENGINEER_SEED.userId, []],
  ]),
  virtualTablesFor: (warehouseConnectionId: string) => MockVirtualTable[] = () => [],
): WarehouseClient {
  /**
   * Finds a listed warehouse by id.
   * @param id - Connection id.
   * @throws {WarehouseServiceError} `404` when no user has it.
   */
  const requireWarehouse = (id: string): Warehouse => {
    const match = [...warehousesByUser.values()].flat().find((w) => w.warehouseConnectionId === id);
    if (!match) throw new WarehouseServiceError(404, "not_found", "Warehouse connection not found");
    return match;
  };

  // `Promise.resolve().then(...)` turns a thrown error into a rejection.
  return {
    checkHealth() {
      return Promise.resolve({ status: "ok", usersService: "ok" });
    },

    listWarehouses(userId) {
      return Promise.resolve().then(() => {
        const list = warehousesByUser.get(userId);
        if (!list) throw new WarehouseServiceError(404, "not_found", "User not found");
        return list.map((warehouse) => ({ ...warehouse }));
      });
    },

    describeWarehouse(id, view = "original") {
      return Promise.resolve().then((): WarehouseDescription => {
        const schemas = structuredClone(DEMO_SCHEMAS);
        return { ...requireWarehouse(id), schemas: view === "virtual" ? overlay(schemas, virtualTablesFor(id)) : schemas };
      });
    },

    sampleData(request) {
      return Promise.resolve().then((): DataSample => {
        requireWarehouse(request.warehouseConnectionId);
        const sampleLimit = request.sampleLimit ?? 25;
        if (request.view === "virtual") {
          const virtual = virtualTablesFor(request.warehouseConnectionId);
          const match = virtual.find((table) => table.schema === request.schema && table.name === request.table);
          if (match) {
            return {
              warehouseConnectionId: request.warehouseConnectionId,
              schema: request.schema,
              table: request.table,
              sampleLimit,
              view: "virtual",
              columns: match.columns.map((column) => column.name),
              rows: structuredClone(match.rows.slice(0, sampleLimit)),
            };
          }
          // A replaced original is swapped out of the virtual warehouse.
          if (virtual.some((table) => table.schema === request.schema && table.virtualOf === request.table)) {
            throw new WarehouseServiceError(404, "not_found", "Table not found");
          }
        }
        const rows = DEMO_ROWS[`${request.schema}.${request.table}`];
        const table = DEMO_SCHEMAS.find((s) => s.name === request.schema)?.tables.find((t) => t.name === request.table);
        if (!rows || !table) throw new WarehouseServiceError(404, "not_found", "Table not found");
        return {
          warehouseConnectionId: request.warehouseConnectionId,
          schema: request.schema,
          table: request.table,
          sampleLimit,
          columns: table.columns.map((column) => column.name),
          rows: structuredClone(rows.slice(0, sampleLimit)),
        };
      });
    },
  };
}

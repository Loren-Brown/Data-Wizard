/**
 * Shared types for the warehouse service integration. They mirror the
 * service's API (`data-wizard/services/warehouse/openapi.yaml`).
 *
 * The UI only depends on the `WarehouseClient` interface, so the in-memory
 * mock and the HTTP client are interchangeable.
 */
import type { Environment } from "../user/types.ts";

/** A warehouse the user can inspect (`GET /warehouse/{userId}`). */
export interface Warehouse {
  /** The users service connection id. */
  warehouseConnectionId: string;
  name: string;
  environment: Environment;
}

/** A table or view column. */
export interface WarehouseColumn {
  name: string;
  /** Postgres type name, e.g. `integer`, `text`. */
  type: string;
  nullable: boolean;
  primaryKey: boolean;
}

/** Which warehouse to read: the real one, or the virtual one with transforms applied. */
export type WarehouseView = "original" | "virtual";

/** A table or view. */
export interface WarehouseTable {
  name: string;
  kind: "table" | "view";
  /** Columns in table order. */
  columns: WarehouseColumn[];
  /** Virtual view only: original, an applied virtual table, or the pending draft. */
  origin?: "original" | "virtual" | "draft";
  /** Virtual view only: the original table a virtual table replaces (`null` for originals and new tables). */
  virtualOf?: string | null;
}

/** A schema and its tables. */
export interface WarehouseSchema {
  name: string;
  tables: WarehouseTable[];
}

/** `GET /warehouse/description/{warehouseConnectionId}`. */
export interface WarehouseDescription extends Warehouse {
  schemas: WarehouseSchema[];
}

/** Input for `POST /warehouse/data`. */
export interface SampleRequest {
  warehouseConnectionId: string;
  schema: string;
  table: string;
  /** 1 to 1000; the service defaults to 25. */
  sampleLimit?: number;
  /** `original` (default) or `virtual`. */
  view?: WarehouseView;
}

/** `POST /warehouse/data` result. */
export interface DataSample {
  warehouseConnectionId: string;
  schema: string;
  table: string;
  sampleLimit: number;
  view?: WarehouseView;
  /** Column names in table order. */
  columns: string[];
  /** One object per row. `bigint`/`numeric` values are strings; NULL is `null`. */
  rows: Record<string, unknown>[];
}

/** The warehouse service's own health result. Never thrown. */
export interface WarehouseServiceHealth {
  status: "ok" | "unavailable";
  /** `unknown` when the warehouse service itself could not be reached. */
  usersService: "ok" | "unreachable" | "unknown";
}

/** Contract every warehouse service client implementation must satisfy. */
export interface WarehouseClient {
  /** Checks the service and the users service behind it. Never rejects. */
  checkHealth(): Promise<WarehouseServiceHealth>;

  /**
   * Lists the user's warehouses.
   * @throws {WarehouseServiceError} e.g. `404` for an unknown user.
   */
  listWarehouses(userId: string): Promise<Warehouse[]>;

  /**
   * Describes a warehouse's schemas, tables, and columns. With `view: "virtual"`,
   * the transform service's virtual tables are laid over it.
   * @throws {WarehouseServiceError} e.g. `422 warehouse_not_supported`, `502 warehouse_unavailable`.
   */
  describeWarehouse(warehouseConnectionId: string, view?: WarehouseView): Promise<WarehouseDescription>;

  /**
   * Reads sample rows from one table or view.
   * @throws {WarehouseServiceError} e.g. `404` for an unknown table.
   */
  sampleData(request: SampleRequest): Promise<DataSample>;
}

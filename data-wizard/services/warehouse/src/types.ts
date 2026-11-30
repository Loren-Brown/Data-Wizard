/** API and upstream types for the warehouse service (see openapi.yaml). */

/** Allowed connection environments (matches the users service). */
export const ENVIRONMENTS = ["demo", "developer", "test", "production"] as const;

/** A connection environment. */
export type Environment = (typeof ENVIRONMENTS)[number];

/** A warehouse connection as returned by the users service. */
export interface Connection {
  id: string;
  userId: string;
  name: string;
  environment: Environment;
  /** Postgres URI. Never returned by this service. */
  address: string;
}

/** One entry of `GET /warehouse/{userId}`. */
export interface Warehouse {
  warehouseConnectionId: string;
  name: string;
  environment: Environment;
}

/** A table or view column. */
export interface Column {
  name: string;
  /** Postgres type name, e.g. `integer`, `text`, `numeric`. */
  type: string;
  nullable: boolean;
  primaryKey: boolean;
}

/** A table or view in a schema. */
export interface Table {
  name: string;
  kind: "table" | "view";
  /** Columns in table order. */
  columns: Column[];
}

/** A schema and its tables, sorted by name. */
export interface Schema {
  name: string;
  tables: Table[];
}

/** Body of `GET /warehouse/description/{warehouseConnectionId}`. */
export interface WarehouseDescription extends Warehouse {
  schemas: Schema[];
}

/** Validated body of `POST /warehouse/data`. */
export interface SampleRequest {
  warehouseConnectionId: string;
  schema: string;
  table: string;
  sampleLimit: number;
}

/** Rows read from one table. */
export interface SampleRows {
  /** Column names in table order. */
  columns: string[];
  rows: Record<string, unknown>[];
}

/** Body of a successful `POST /warehouse/data`. */
export interface DataSample extends SampleRequest, SampleRows {}

/** Sample size when the request gives none. */
export const DEFAULT_SAMPLE_LIMIT = 25;

/** Largest allowed sample size. */
export const MAX_SAMPLE_LIMIT = 1000;

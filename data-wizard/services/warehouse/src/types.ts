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

/** Which warehouse a request reads: the real one, or the virtual one with transforms applied. */
export const VIEWS = ["original", "virtual"] as const;

/** A warehouse view. */
export type View = (typeof VIEWS)[number];

/** Where a table in a virtual description comes from. */
export type TableOrigin = "original" | "virtual" | "draft";

/** A table or view in a schema. */
export interface Table {
  name: string;
  kind: "table" | "view";
  /** Columns in table order. */
  columns: Column[];
  /** Virtual view only: original, an applied virtual table, or a draft one. */
  origin?: TableOrigin;
  /** Virtual view only: the original table a virtual table replaces (`null` for originals and new tables). */
  virtualOf?: string | null;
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
  /** Original (default) or virtual. */
  view: View;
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

/** A virtual table column, as reported by the transform service. */
export interface VirtualColumn {
  name: string;
  /** Postgres type name from the warehouse check. */
  type: string;
}

/**
 * One current virtual table, from the transform service's
 * `GET /transform/virtual/{warehouseConnectionId}`.
 */
export interface VirtualTable {
  schema: string;
  /** Served name, with the `_virtual` postfix. */
  name: string;
  /** The original table it replaces, or `null` for a new table. */
  virtualOf: string | null;
  mode: "replace" | "new";
  /** An approved version, or the pending draft. */
  origin: "applied" | "draft";
  changeSetId: string;
  version: number;
  /** A single self-contained SELECT. Runs only inside the read-only wrapper. */
  compiledSql: string;
  columns: VirtualColumn[];
  /** Declared (not enforced) primary key columns. */
  primaryKey: string[];
}

/** One query to check, in `POST /warehouse/virtual/check`. */
export interface CheckQuery {
  /** Caller's label for the result (e.g. the virtual table name). */
  name: string;
  sql: string;
}

/** Validated body of `POST /warehouse/virtual/check`. */
export interface CheckRequest {
  warehouseConnectionId: string;
  queries: CheckQuery[];
  /** Rows read on trial to catch errors that only happen on data. */
  trialRows: number;
}

/** The outcome of checking one query. */
export interface CheckResult {
  name: string;
  ok: boolean;
  /** Output columns and their types, when ok. */
  columns?: VirtualColumn[];
  /** The Postgres error, when not ok. */
  error?: string;
}

/** The `_virtual` postfix the transform service gives every virtual table. */
export const VIRTUAL_SUFFIX = "_virtual";

/** Most queries one check request may hold. */
export const MAX_CHECK_QUERIES = 20;

/** Longest query a check request may hold, in characters. */
export const MAX_CHECK_SQL_CHARS = 50_000;

/** Trial rows when a check request gives none. */
export const DEFAULT_TRIAL_ROWS = 100;

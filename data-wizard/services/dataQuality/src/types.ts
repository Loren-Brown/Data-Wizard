/**
 * Data types for the data quality service. API bodies are camelCase; see
 * `openapi.yaml`.
 */

/** Warehouse connection environments (matches the users service). */
export const ENVIRONMENTS = ["demo", "developer", "test", "production"] as const;

/** A warehouse connection, as returned by the users service. */
export interface Connection {
  id: string;
  /** The owner; quality rows are stored under this user. */
  userId: string;
  name: string;
  environment: (typeof ENVIRONMENTS)[number];
  /** Postgres URI. May hold credentials: never returned or logged. */
  address: string;
}

/** A warehouse column (from the warehouse service's description). */
export interface WarehouseColumn {
  name: string;
  type: string;
  nullable: boolean;
  primaryKey: boolean;
}

/** A warehouse table or view. */
export interface WarehouseTable {
  name: string;
  kind: "table" | "view";
  columns: WarehouseColumn[];
}

/** Body of the warehouse service's `GET /warehouse/description/{warehouseConnectionId}`. */
export interface WarehouseDescription {
  schemas: { name: string; tables: WarehouseTable[] }[];
}

/**
 * One sample row from the warehouse service's `POST /warehouse/data`, keyed by
 * column name. `bigint`/`numeric` are strings, dates are ISO strings, NULL is `null`.
 */
export type SampleRow = Record<string, unknown>;

/** Issue statuses (matches the column_data_quality CHECK). */
export const ISSUE_STATUSES = ["active", "hidden", "resolved", "stale"] as const;

/** An issue's status. Only `active` issues count toward a column's status. */
export type IssueStatus = (typeof ISSUE_STATUSES)[number];

/** An issue ready to store: a catalog entry plus the agent's attributes. */
export interface NewIssue {
  issueId: string;
  name: string;
  description: string;
  weight: number;
  attributes: Record<string, unknown>;
}

/** A stored issue. */
export interface Issue extends NewIssue {
  /** Row uuid. */
  id: string;
  status: IssueStatus;
  createdAt: string;
  updatedAt: string;
}

/** One column's result. */
export interface ColumnResult {
  column: string;
  /** min(5, sum of active issue weights), one decimal. 0 is good, 5 is bad. */
  status: number;
  issues: Issue[];
}

/** Body of `POST /data-quality/evaluate/table` and `…/column`. */
export interface EvaluationResult {
  warehouseConnectionId: string;
  schema: string;
  table: string;
  /** ISO timestamp. */
  evaluatedAt: string;
  columns: ColumnResult[];
}

/** One evaluated column in `GET /data-quality/results/{warehouseConnectionId}`. */
export interface StoredColumnQuality extends ColumnResult {
  schema: string;
  table: string;
  /** ISO timestamp of the column's last check. */
  evaluatedAt: string;
}

/** What to check: a table, or one of its columns. */
export interface EvaluationTarget {
  warehouseConnectionId: string;
  schema: string;
  table: string;
  /** Set for a single-column check. */
  column?: string;
}

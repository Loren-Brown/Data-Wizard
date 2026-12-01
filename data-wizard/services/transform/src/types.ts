/**
 * Data types for the transform service. API bodies are camelCase; see
 * `openapi.yaml`. Stored names are base names (`messy`); the `_virtual`
 * postfix is added only when tables are served or exported.
 */

/** Warehouse connection environments (matches the users service). */
export const ENVIRONMENTS = ["demo", "developer", "test", "production"] as const;

/** A warehouse connection, as returned by the users service. */
export interface Connection {
  id: string;
  /** The owner; change sets are stored under this user. */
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

/** Body of the warehouse service's original description (only what this service reads). */
export interface WarehouseDescription {
  schemas: { name: string; tables: WarehouseTable[] }[];
}

/** One sample row from the warehouse service, keyed by column name. */
export type SampleRow = Record<string, unknown>;

/** A column of a virtual table, from the warehouse check. */
export interface VirtualColumn {
  name: string;
  /** Postgres type name, e.g. `integer`, `text[]`. */
  type: string;
}

/** The postfix every virtual table is served and exported with. */
export const VIRTUAL_SUFFIX = "_virtual";

/**
 * The served name of a virtual table.
 * @param baseName - Stored base name, e.g. `messy`.
 */
export function virtualName(baseName: string): string {
  return `${baseName}${VIRTUAL_SUFFIX}`;
}

/** Change set statuses (matches the transform_change_set CHECK). */
export const CHANGE_SET_STATUSES = ["draft", "applied", "rolled_back", "discarded"] as const;

/** A change set's status. */
export type ChangeSetStatus = (typeof CHANGE_SET_STATUSES)[number];

/** `replace` swaps out the original table of the same name; `new` adds a table. */
export type TableMode = "replace" | "new";

/** What a fix was asked for. */
export interface FixTarget {
  warehouseConnectionId: string;
  schema: string;
  table: string;
  /** Set for a column fix. */
  column?: string;
}

/** One virtual table version, as stored. */
export interface StoredVersion {
  id: string;
  changeSetId: string;
  connectionId: string;
  schema: string;
  /** Base name, without the postfix. */
  table: string;
  mode: TableMode;
  version: number;
  /** The agent's SELECT with `{{ source() }}`, `{{ ref() }}` and macro placeholders. */
  sqlTemplate: string;
  /** The self-contained SELECT compiled when the version was saved. */
  compiledSql: string;
  columns: VirtualColumn[];
  primaryKey: string[];
  createdAt: Date;
}

/** A change set, as stored, with its versions. */
export interface StoredChangeSet {
  id: string;
  userId: string;
  connectionId: string;
  targetSchema: string;
  targetTable: string;
  targetColumn: string | null;
  issueIds: string[];
  summary: string;
  status: ChangeSetStatus;
  disabled: boolean;
  createdAt: Date;
  appliedAt: Date | null;
  rolledBackAt: Date | null;
  versions: StoredVersion[];
}

/** A current virtual table: a stored version plus its change set's status. */
export interface CurrentVersion extends StoredVersion {
  /** `applied`, or `draft` when the pending draft is included. */
  changeSetStatus: "applied" | "draft";
}

/** One table of a draft to save. Its version number is assigned by the repository. */
export interface NewVersion {
  schema: string;
  table: string;
  mode: TableMode;
  sqlTemplate: string;
  compiledSql: string;
  columns: VirtualColumn[];
  primaryKey: string[];
}

/** A draft to save. */
export interface NewDraft {
  userId: string;
  connectionId: string;
  target: FixTarget;
  issueIds: string[];
  summary: string;
  tables: NewVersion[];
}

/** A table of a change set, in API responses (no SQL). */
export interface ChangeSetTable {
  schema: string;
  /** Served name, with the postfix. */
  name: string;
  /** The original table it replaces, or `null` for a new table. */
  virtualOf: string | null;
  mode: TableMode;
  version: number;
  columns: VirtualColumn[];
  primaryKey: string[];
}

/** A change set, in API responses (no SQL is ever returned here). */
export interface ChangeSet {
  changeSetId: string;
  warehouseConnectionId: string;
  target: { schema: string; table: string; column: string | null };
  issueIds: string[];
  summary: string;
  status: ChangeSetStatus;
  tables: ChangeSetTable[];
  createdAt: string;
  appliedAt: string | null;
  rolledBackAt: string | null;
}

/** A current virtual table, in `GET /transform/virtual/{id}` (for the warehouse service). */
export interface VirtualTable {
  schema: string;
  /** Served name, with the postfix. */
  name: string;
  virtualOf: string | null;
  mode: TableMode;
  origin: "applied" | "draft";
  changeSetId: string;
  version: number;
  /** A self-contained SELECT, compiled from the current templates. */
  compiledSql: string;
  columns: VirtualColumn[];
  primaryKey: string[];
}

/** An active data quality issue, from the data quality service. */
export interface QualityIssue {
  issueId: string;
  name: string;
  description: string;
  weight: number;
  attributes: Record<string, unknown>;
}

/** One checked column's active issues. */
export interface ColumnIssues {
  column: string;
  issues: QualityIssue[];
}

/** One query to check through the warehouse service. */
export interface CheckQuery {
  name: string;
  sql: string;
}

/** The warehouse service's check result for one query. */
export interface CheckResult {
  name: string;
  ok: boolean;
  columns?: VirtualColumn[];
  error?: string;
}

/**
 * Shared types for the transform service integration. They mirror the
 * service's API (`data-wizard/services/transform/openapi.yaml`).
 *
 * The UI only depends on the `TransformClient` interface, so the in-memory
 * mock and the HTTP client are interchangeable. No SQL ever reaches the UI.
 */

/** A column of a virtual table. */
export interface VirtualColumn {
  name: string;
  type: string;
}

/** A table of a change set. */
export interface ChangeSetTable {
  schema: string;
  /** Served name, `<table>_virtual`. */
  name: string;
  /** The original table it replaces, or `null` for a new table. */
  virtualOf: string | null;
  mode: "replace" | "new";
  version: number;
  columns: VirtualColumn[];
  primaryKey: string[];
}

/** A change set's status. */
export type ChangeSetStatus = "draft" | "applied" | "rolled_back" | "discarded";

/** One fix. */
export interface ChangeSet {
  changeSetId: string;
  warehouseConnectionId: string;
  target: { schema: string; table: string; column: string | null };
  issueIds: string[];
  /** Plain-language description of the change, for the user. */
  summary: string;
  status: ChangeSetStatus;
  tables: ChangeSetTable[];
  createdAt: string;
  appliedAt: string | null;
  rolledBackAt: string | null;
}

/** `GET /transform/changes/{id}`. */
export interface ChangeHistory {
  draft: ChangeSet | null;
  /** Newest first. */
  applied: ChangeSet[];
}

/** What to fix. */
export interface FixTarget {
  warehouseConnectionId: string;
  schema: string;
  table: string;
  /** Set for a column fix. */
  column?: string;
}

/** Export formats. */
export type ExportFormat = "sql" | "dbt";

/** A downloaded export. */
export interface ExportFile {
  fileName: string;
  content: Blob;
}

/** One dependency's state in the health result. */
export type TransformDependencyState = "ok" | "unreachable" | "unknown";

/** The transform service's health. Never thrown: an unreachable service is `unavailable`. */
export interface TransformServiceHealth {
  status: "ok" | "unavailable";
  database: TransformDependencyState;
  usersService: TransformDependencyState;
  warehouseService: TransformDependencyState;
  dataQualityService: TransformDependencyState;
  agentService: TransformDependencyState;
}

/** Contract every transform service client implementation must satisfy. */
export interface TransformClient {
  /** Checks the service and its dependencies. Never rejects. */
  checkHealth(): Promise<TransformServiceHealth>;
  /**
   * Asks the agent for a fix and saves it as a draft. Slow: waits for the agent.
   * @throws {TransformServiceError} e.g. `409 draft_pending`, `422 no_issues`, `504 fix_timeout`.
   */
  fix(target: FixTarget): Promise<ChangeSet>;
  /** The draft and the applied change sets. */
  getChanges(warehouseConnectionId: string): Promise<ChangeHistory>;
  /**
   * Applies the draft.
   * @throws {TransformServiceError} `409 no_draft`.
   */
  approve(warehouseConnectionId: string): Promise<ChangeSet>;
  /**
   * Discards the draft, or else undoes the latest applied change set.
   * @throws {TransformServiceError} `409 nothing_to_roll_back`.
   */
  rollback(warehouseConnectionId: string): Promise<ChangeSet>;
  /** Clears every transform of the warehouse (kept as history by the service). */
  reset(warehouseConnectionId: string): Promise<void>;
  /**
   * Downloads the approved transforms.
   * @throws {TransformServiceError} `409 nothing_to_export`.
   */
  exportTransforms(warehouseConnectionId: string, format: ExportFormat): Promise<ExportFile>;
}

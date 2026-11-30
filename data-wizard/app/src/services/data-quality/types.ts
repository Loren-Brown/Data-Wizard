/**
 * Types for the data quality service integration. They mirror the service's
 * API (`data-wizard/services/dataQuality/openapi.yaml`).
 *
 * The data quality service is NOT SECURE (POC, no authentication).
 */

/** An issue's status. Only `active` issues count toward a column's status. */
export type QualityIssueStatus = "active" | "hidden" | "resolved" | "stale";

/** One stored issue. */
export interface QualityIssue {
  id: string;
  /** Catalog id, e.g. `boolean_as_text`. */
  issueId: string;
  name: string;
  description: string;
  /** How much it adds to the column's 0–5 status. */
  weight: number;
  /** Issue-specific evidence (counts, rates, examples, suggestions). */
  attributes: Record<string, unknown>;
  status: QualityIssueStatus;
  createdAt: string;
  updatedAt: string;
}

/** One column's quality. */
export interface ColumnQuality {
  column: string;
  /** min(5, sum of active weights). 0 is good, 5 or more is bad. */
  status: number;
  issues: QualityIssue[];
  /** ISO time of the last check. */
  evaluatedAt: string;
}

/** A table to check or look up. */
export interface QualityTableRef {
  warehouseConnectionId: string;
  schema: string;
  table: string;
}

/** Result of an evaluate call. */
export interface EvaluationResult extends QualityTableRef {
  evaluatedAt: string;
  columns: Omit<ColumnQuality, "evaluatedAt">[];
}

/** One dependency's state in the health result. */
export type QualityDependencyState = "ok" | "unreachable" | "unknown";

/** The data quality service's health. Never thrown: an unreachable service is `unavailable`. */
export interface DataQualityServiceHealth {
  status: "ok" | "unavailable";
  database: QualityDependencyState;
  usersService: QualityDependencyState;
  warehouseService: QualityDependencyState;
  agentService: QualityDependencyState;
}

/** Contract every data quality client implementation must satisfy. */
export interface DataQualityClient {
  /** Checks the service and its dependencies. Never rejects. */
  checkHealth(): Promise<DataQualityServiceHealth>;
  /**
   * Checks every column of a table (waits up to the service's timeout, 120 s by default).
   * @throws {DataQualityServiceError}
   */
  evaluateTable(target: QualityTableRef): Promise<EvaluationResult>;
  /**
   * Checks one column.
   * @throws {DataQualityServiceError}
   */
  evaluateColumn(target: QualityTableRef & { column: string }): Promise<EvaluationResult>;
  /**
   * Stored results for a table (columns never checked are absent).
   * @throws {DataQualityServiceError}
   */
  getResults(target: QualityTableRef): Promise<ColumnQuality[]>;
}

/**
 * In-memory DataQualityClient, used by tests and when
 * PUBLIC_USE_MOCK_SERVICES=true. Checks use the mock warehouse's columns and
 * scripted issues; results are kept in memory and returned by getResults,
 * with the same stale rule as the service (a re-check replaces a column's
 * active issues).
 */
import { DEMO_SCHEMAS } from "../warehouse/mock-warehouse-client.ts";
import { DataQualityServiceError } from "./errors.ts";
import type { ColumnQuality, DataQualityClient, EvaluationResult, QualityIssue, QualityTableRef } from "./types.ts";

/** A scripted issue: catalog id, weight, and optional details. */
export interface MockIssue {
  issueId: string;
  name?: string;
  description?: string;
  weight: number;
  attributes?: Record<string, unknown>;
}

/** Options for {@link createMockDataQualityClient}. */
export interface MockDataQualityOptions {
  /** Issues found per `schema.table.column`; other columns are clean. */
  issues?: Record<string, MockIssue[]>;
  /** Delay before an evaluate call resolves, in milliseconds. */
  delayMs?: number;
}

/** Demo issues: one yellow column and one red column. */
export const DEFAULT_MOCK_ISSUES: Record<string, MockIssue[]> = {
  "movie.movies.genres": [
    {
      issueId: "should_be_own_table",
      name: "Should be its own table",
      description: "The column holds lists of values (like tags) that belong in their own table.",
      weight: 1.5,
      attributes: { separator: "|", examples: ["Adventure|Animation|Children"] },
    },
  ],
  "movie.ratings.rating": [
    { issueId: "missing_values_severe", name: "Missing values (over 1%)", description: "Many ratings are missing.", weight: 2, attributes: { missingRate: 0.04 } },
    { issueId: "money_not_two_decimals", name: "Money not 2 decimal places", description: "Not stored with 2 decimals.", weight: 1, attributes: {} },
    { issueId: "should_split", name: "Should be split", description: "Combines several values.", weight: 2, attributes: {} },
  ],
};

/**
 * Rounds a column status: min(5, sum of active weights), one decimal.
 * @param issues - Issues.
 */
const statusOf = (issues: readonly QualityIssue[]): number =>
  Math.round(Math.min(5, issues.filter((i) => i.status === "active").reduce((sum, i) => sum + i.weight, 0)) * 10) / 10;

/** Mock client plus a way to make the next evaluate call fail. */
export interface MockDataQualityClient extends DataQualityClient {
  /** When set, the next evaluate call rejects with this error. */
  failNext: DataQualityServiceError | null;
}

/**
 * Creates a mock data quality client.
 * @param options - Scripted issues and delay.
 */
export function createMockDataQualityClient(options: MockDataQualityOptions = {}): MockDataQualityClient {
  const scripted = options.issues ?? DEFAULT_MOCK_ISSUES;
  const stored = new Map<string, ColumnQuality>();
  let nextId = 1;

  /** Storage key for a column. */
  const keyOf = (target: QualityTableRef, column: string): string =>
    JSON.stringify([target.warehouseConnectionId, target.schema, target.table, column]);

  /**
   * Runs a check for some columns of a table.
   * @param target - The table.
   * @param only - One column, or all when undefined.
   */
  async function evaluate(target: QualityTableRef, only?: string): Promise<EvaluationResult> {
    if (options.delayMs) await new Promise((resolve) => setTimeout(resolve, options.delayMs));
    if (client.failNext) {
      const error = client.failNext;
      client.failNext = null;
      throw error;
    }
    const table = DEMO_SCHEMAS.find((s) => s.name === target.schema)?.tables.find((t) => t.name === target.table);
    if (!table) throw new DataQualityServiceError(404, "not_found", `Table ${target.schema}.${target.table} not found`);
    const columns = table.columns.filter((c) => only === undefined || c.name === only);
    if (columns.length === 0) throw new DataQualityServiceError(404, "not_found", `Column ${only ?? ""} not found`);

    const evaluatedAt = new Date().toISOString();
    const results = columns.map((column) => {
      const issues: QualityIssue[] = (scripted[`${target.schema}.${target.table}.${column.name}`] ?? []).map((issue) => ({
        id: `mock-issue-${String(nextId++)}`,
        issueId: issue.issueId,
        name: issue.name ?? issue.issueId,
        description: issue.description ?? "",
        weight: issue.weight,
        attributes: issue.attributes ?? {},
        status: "active",
        createdAt: evaluatedAt,
        updatedAt: evaluatedAt,
      }));
      const result: ColumnQuality = { column: column.name, status: statusOf(issues), issues, evaluatedAt };
      stored.set(keyOf(target, column.name), result);
      return { column: result.column, status: result.status, issues: result.issues };
    });
    return { ...target, evaluatedAt, columns: results };
  }

  const client: MockDataQualityClient = {
    failNext: null,
    checkHealth() {
      return Promise.resolve({ status: "ok", database: "ok", usersService: "ok", warehouseService: "ok", agentService: "ok" });
    },
    evaluateTable(target) {
      return evaluate(target);
    },
    evaluateColumn(target) {
      return evaluate(target, target.column);
    },
    getResults(target) {
      const prefix = JSON.stringify([target.warehouseConnectionId, target.schema, target.table]).slice(0, -1);
      return Promise.resolve([...stored.entries()].filter(([key]) => key.startsWith(prefix)).map(([, value]) => value));
    },
  };
  return client;
}

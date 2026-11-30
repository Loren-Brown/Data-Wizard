/**
 * In-memory QualityRepository for unit tests, with the same rules as the
 * Postgres version (stale marking, hidden/resolved suppression, evaluation
 * markers). Tests can make the next save fail to check rollback behaviour.
 */
import type { QualityRepository } from "../../src/storage/quality-repository.ts";
import { statusOf } from "../../src/evaluation/scoring.ts";
import type { Issue, StoredColumnQuality } from "../../src/types.ts";

/** A stored issue with its location. */
export interface StoredIssue extends Issue {
  connectionId: string;
  userId: string;
  schema: string;
  table: string;
  column: string;
}

/** In-memory repository plus inspection hooks. */
export interface InMemoryQualityRepository extends QualityRepository {
  issues: StoredIssue[];
  evaluations: Map<string, { userId: string; evaluatedAt: string }>;
  databaseDown: boolean;
  /** When set, the next save throws this before changing anything. */
  failNextSave: Error | null;
  saveCalls: number;
}

/** Key for one column. */
const key = (connectionId: string, schema: string, table: string, column: string): string =>
  JSON.stringify([connectionId, schema, table, column]);

/** Creates an empty in-memory repository. */
export function createInMemoryQualityRepository(): InMemoryQualityRepository {
  let nextId = 1;
  const repo: InMemoryQualityRepository = {
    issues: [],
    evaluations: new Map(),
    databaseDown: false,
    failNextSave: null,
    saveCalls: 0,

    ping() {
      return Promise.resolve(!repo.databaseDown);
    },

    saveEvaluation(input) {
      repo.saveCalls += 1;
      if (repo.failNextSave) {
        const error = repo.failNextSave;
        repo.failNextSave = null;
        return Promise.reject(error);
      }
      const now = input.evaluatedAt.toISOString();
      const saved = new Map<string, Issue[]>();
      for (const column of input.columns) {
        const at = (issue: StoredIssue): boolean =>
          issue.connectionId === input.connectionId &&
          issue.schema === input.schema &&
          issue.table === input.table &&
          issue.column === column.column;
        for (const issue of repo.issues.filter((candidate) => at(candidate) && candidate.status === "active")) {
          issue.status = "stale";
          issue.updatedAt = now;
        }
        const suppressed = new Set(
          repo.issues.filter((c) => at(c) && (c.status === "hidden" || c.status === "resolved")).map((c) => c.issueId),
        );
        const inserted = column.issues
          .filter((issue) => !suppressed.has(issue.issueId))
          .map((issue): StoredIssue => ({
            ...issue,
            id: `00000000-0000-4000-8000-${String(nextId++).padStart(12, "0")}`,
            status: "active",
            createdAt: now,
            updatedAt: now,
            connectionId: input.connectionId,
            userId: input.userId,
            schema: input.schema,
            table: input.table,
            column: column.column,
          }));
        repo.issues.push(...inserted);
        repo.evaluations.set(key(input.connectionId, input.schema, input.table, column.column), {
          userId: input.userId,
          evaluatedAt: now,
        });
        saved.set(column.column, inserted.map(toIssue));
      }
      return Promise.resolve(saved);
    },

    listResults(connectionId, query) {
      const results: StoredColumnQuality[] = [];
      for (const [mapKey, evaluation] of [...repo.evaluations.entries()].sort()) {
        const [conn, schema, table, column] = JSON.parse(mapKey) as [string, string, string, string];
        if (conn !== connectionId) continue;
        if (query.schema !== undefined && schema !== query.schema) continue;
        if (query.table !== undefined && table !== query.table) continue;
        const issues = repo.issues
          .filter((i) => i.connectionId === conn && i.schema === schema && i.table === table && i.column === column)
          .filter((i) => query.includeStale || i.status !== "stale")
          .map(toIssue);
        results.push({ schema, table, column, evaluatedAt: evaluation.evaluatedAt, status: statusOf(issues), issues });
      }
      return Promise.resolve(results);
    },
  };
  return repo;
}

/**
 * Strips location fields from a stored issue.
 * @param issue - Stored issue.
 */
function toIssue(issue: StoredIssue): Issue {
  return {
    id: issue.id,
    issueId: issue.issueId,
    name: issue.name,
    description: issue.description,
    weight: issue.weight,
    attributes: issue.attributes,
    status: issue.status,
    createdAt: issue.createdAt,
    updatedAt: issue.updatedAt,
  };
}

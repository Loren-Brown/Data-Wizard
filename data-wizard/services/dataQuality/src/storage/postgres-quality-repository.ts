/**
 * QualityRepository backed by the data-wizard Postgres database (Bun.sql).
 * Tables: column_data_quality (one row per issue) and
 * column_quality_evaluation (one row per evaluated column).
 */
import { SQL, type TransactionSQL } from "bun";
import type { DatabaseConfig } from "../config.ts";
import type { QualityRepository } from "./quality-repository.ts";
import { statusOf } from "../evaluation/scoring.ts";
import type { Issue, IssueStatus, StoredColumnQuality } from "../types.ts";

/** Repository plus a way to close its pool. */
export interface PostgresQualityRepository extends QualityRepository {
  close(): Promise<void>;
}

/** A column_data_quality row. */
interface IssueRow {
  uuid: string;
  schema_name: string;
  table_name: string;
  column_name: string;
  issue_id: string;
  problem_name: string;
  problem_description: string;
  /** numeric comes back as a string. */
  issue_weight: string | number;
  /** jsonb: an object, or its text in some drivers. */
  attributes: unknown;
  status: IssueStatus;
  created_at: Date;
  updated_at: Date;
}

/** A column_quality_evaluation row. */
interface EvaluationRow {
  schema_name: string;
  table_name: string;
  column_name: string;
  evaluated_at: Date;
}

/**
 * Converts a column_data_quality row to an Issue.
 * @param row - Database row.
 */
function toIssue(row: IssueRow): Issue {
  const attributes: unknown = typeof row.attributes === "string" ? JSON.parse(row.attributes) : row.attributes;
  return {
    id: row.uuid,
    issueId: row.issue_id,
    name: row.problem_name,
    description: row.problem_description,
    weight: Number(row.issue_weight),
    attributes: typeof attributes === "object" && attributes !== null ? (attributes as Record<string, unknown>) : {},
    status: row.status,
    createdAt: row.created_at.toISOString(),
    updatedAt: row.updated_at.toISOString(),
  };
}

/** Key for grouping by column. */
const columnKey = (schema: string, table: string, column: string): string => JSON.stringify([schema, table, column]);

/**
 * Creates the Postgres repository with its own connection pool.
 * @param database - Connection settings.
 */
export function createPostgresQualityRepository(database: DatabaseConfig): PostgresQualityRepository {
  const sql = new SQL({ ...database });

  /**
   * Saves one column inside the evaluation's transaction.
   * @param tx - Transaction.
   * @param input - Evaluation-level values.
   * @param column - The column and its new issues.
   */
  async function saveColumn(
    tx: TransactionSQL,
    input: Parameters<QualityRepository["saveEvaluation"]>[0],
    column: Parameters<QualityRepository["saveEvaluation"]>[0]["columns"][number],
  ): Promise<Issue[]> {
    const where = { connection: input.connectionId, schema: input.schema, table: input.table, column: column.column };
    // 1. Earlier active issues become stale.
    await tx`
      UPDATE column_data_quality SET status = 'stale', updated_at = now()
      WHERE connection_id = ${where.connection} AND schema_name = ${where.schema}
        AND table_name = ${where.table} AND column_name = ${where.column} AND status = 'active'`;
    // 2. Issues the user hid or resolved are not raised again.
    const suppressed = new Set(
      ((await tx`
        SELECT DISTINCT issue_id FROM column_data_quality
        WHERE connection_id = ${where.connection} AND schema_name = ${where.schema}
          AND table_name = ${where.table} AND column_name = ${where.column}
          AND status IN ('hidden', 'resolved')`) as { issue_id: string }[]).map((row) => row.issue_id),
    );
    // 3. New issues are inserted as active.
    const inserted: Issue[] = [];
    for (const issue of column.issues.filter((candidate) => !suppressed.has(candidate.issueId))) {
      const rows = (await tx`
        INSERT INTO column_data_quality
          (user_id, connection_id, schema_name, table_name, column_name, issue_id,
           problem_name, problem_description, issue_weight, attributes, status)
        VALUES (${input.userId}, ${where.connection}, ${where.schema}, ${where.table}, ${where.column}, ${issue.issueId},
                ${issue.name}, ${issue.description}, ${issue.weight}, ${JSON.stringify(issue.attributes)}::jsonb, 'active')
        RETURNING *`) as IssueRow[];
      for (const row of rows) inserted.push(toIssue(row));
    }
    // 4. Record the check, even with no issues.
    await tx`
      INSERT INTO column_quality_evaluation (connection_id, schema_name, table_name, column_name, user_id, evaluated_at)
      VALUES (${where.connection}, ${where.schema}, ${where.table}, ${where.column}, ${input.userId}, ${input.evaluatedAt})
      ON CONFLICT (connection_id, schema_name, table_name, column_name)
      DO UPDATE SET evaluated_at = EXCLUDED.evaluated_at, user_id = EXCLUDED.user_id`;
    return inserted;
  }

  return {
    async ping() {
      try {
        await sql`SELECT 1`;
        return true;
      } catch {
        return false;
      }
    },

    async saveEvaluation(input) {
      return sql.begin(async (tx) => {
        const saved = new Map<string, Issue[]>();
        for (const column of input.columns) saved.set(column.column, await saveColumn(tx, input, column));
        return saved;
      });
    },

    async listResults(connectionId, query) {
      // A NULL filter matches everything.
      const schema = query.schema ?? null;
      const table = query.table ?? null;
      const evaluations = (await sql`
        SELECT schema_name, table_name, column_name, evaluated_at FROM column_quality_evaluation
        WHERE connection_id = ${connectionId}
          AND (${schema}::text IS NULL OR schema_name = ${schema})
          AND (${table}::text IS NULL OR table_name = ${table})
        ORDER BY schema_name, table_name, column_name`) as EvaluationRow[];
      const issues = (await sql`
        SELECT * FROM column_data_quality
        WHERE connection_id = ${connectionId}
          AND (${schema}::text IS NULL OR schema_name = ${schema})
          AND (${table}::text IS NULL OR table_name = ${table})
          AND (${query.includeStale} OR status <> 'stale')
        ORDER BY created_at, issue_id`) as IssueRow[];

      const byColumn = new Map<string, Issue[]>();
      for (const row of issues) {
        const key = columnKey(row.schema_name, row.table_name, row.column_name);
        byColumn.set(key, [...(byColumn.get(key) ?? []), toIssue(row)]);
      }
      return evaluations.map((row): StoredColumnQuality => {
        const columnIssues = byColumn.get(columnKey(row.schema_name, row.table_name, row.column_name)) ?? [];
        return {
          schema: row.schema_name,
          table: row.table_name,
          column: row.column_name,
          evaluatedAt: row.evaluated_at.toISOString(),
          status: statusOf(columnIssues),
          issues: columnIssues,
        };
      });
    },

    async close() {
      await sql.close();
    },
  };
}

/**
 * TransformRepository on the data-wizard database with Bun.sql. See
 * `scripts/dev/databases/sql/10-data-wizard-schema.sql` for the
 * transform_change_set and virtual_table_version tables.
 */
import { SQL } from "bun";
import type { DatabaseConfig } from "../config.ts";
import { HttpError } from "../http.ts";
import type { ChangeSetStatus, CurrentVersion, StoredChangeSet, StoredVersion, TableMode, VirtualColumn } from "../types.ts";
import type { RollbackResult, TransformRepository } from "./transform-repository.ts";

/** A transform_change_set row. */
interface ChangeSetRow {
  uuid: string;
  user_id: string;
  connection_id: string;
  target_schema: string;
  target_table: string;
  target_column: string | null;
  issue_ids: string[];
  summary: string;
  status: ChangeSetStatus;
  disabled: boolean;
  created_at: Date;
  applied_at: Date | null;
  rolled_back_at: Date | null;
}

/** A virtual_table_version row (plus the change set status for current-state reads). */
interface VersionRow {
  uuid: string;
  change_set_id: string;
  connection_id: string;
  schema_name: string;
  table_name: string;
  mode: TableMode;
  version: number;
  sql_template: string;
  compiled_sql: string;
  columns: VirtualColumn[];
  primary_key: string[];
  created_at: Date;
  change_set_status?: ChangeSetStatus;
}

/** The repository plus `close()`. */
export type PostgresTransformRepository = TransformRepository;

/**
 * Maps a version row.
 * @param row - Database row.
 */
function toVersion(row: VersionRow): StoredVersion {
  return {
    id: row.uuid,
    changeSetId: row.change_set_id,
    connectionId: row.connection_id,
    schema: row.schema_name,
    table: row.table_name,
    mode: row.mode,
    version: row.version,
    sqlTemplate: row.sql_template,
    compiledSql: row.compiled_sql,
    columns: row.columns,
    primaryKey: row.primary_key,
    createdAt: row.created_at,
  };
}

/**
 * Maps a change set row and its versions.
 * @param row - Database row.
 * @param versions - Its version rows.
 */
function toChangeSet(row: ChangeSetRow, versions: VersionRow[]): StoredChangeSet {
  return {
    id: row.uuid,
    userId: row.user_id,
    connectionId: row.connection_id,
    targetSchema: row.target_schema,
    targetTable: row.target_table,
    targetColumn: row.target_column,
    issueIds: [...row.issue_ids],
    summary: row.summary,
    status: row.status,
    disabled: row.disabled,
    createdAt: row.created_at,
    appliedAt: row.applied_at,
    rolledBackAt: row.rolled_back_at,
    versions: versions.filter((version) => version.change_set_id === row.uuid).map(toVersion),
  };
}

/**
 * True for a unique-index violation on the one-draft index.
 * @param error - Anything Bun.sql threw.
 */
function isDraftConflict(error: unknown): boolean {
  return error instanceof Error && (error as { errno?: unknown }).errno === "23505" && error.message.includes("transform_change_set_one_draft_idx");
}

/**
 * Creates the repository with its own connection pool.
 * @param config - data-wizard connection settings.
 */
export function createPostgresTransformRepository(config: DatabaseConfig): PostgresTransformRepository {
  const sql = new SQL({ ...config, max: 5 });

  /**
   * Loads change sets with their versions.
   * @param db - Connection or transaction.
   * @param rows - Change set rows.
   */
  async function withVersions(db: SQL, rows: ChangeSetRow[]): Promise<StoredChangeSet[]> {
    if (rows.length === 0) return [];
    const ids = rows.map((row) => row.uuid);
    const versions = (await db`
      SELECT * FROM virtual_table_version
      WHERE change_set_id IN (SELECT jsonb_array_elements_text(${JSON.stringify(ids)}::text::jsonb)::uuid)
      ORDER BY schema_name, table_name`) as VersionRow[];
    return rows.map((row) => toChangeSet(row, versions));
  }

  /**
   * The live draft row of a connection, locked when in a transaction.
   * @param db - Connection or transaction.
   * @param connectionId - Connection.
   */
  async function draftRow(db: SQL, connectionId: string): Promise<ChangeSetRow | undefined> {
    const rows = (await db`
      SELECT * FROM transform_change_set
      WHERE connection_id = ${connectionId} AND status = 'draft' AND NOT disabled
      FOR UPDATE`) as ChangeSetRow[];
    return rows[0];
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

    async currentVersions(connectionId, includeDraft) {
      // Per table: the draft (when included) first, then the newest applied version.
      const rows = (await sql`
        SELECT DISTINCT ON (v.schema_name, v.table_name) v.*, c.status AS change_set_status
        FROM virtual_table_version v
        JOIN transform_change_set c ON c.uuid = v.change_set_id
        WHERE v.connection_id = ${connectionId}
          AND NOT c.disabled
          AND (c.status = 'applied' OR (c.status = 'draft' AND ${includeDraft}))
        ORDER BY v.schema_name, v.table_name, (c.status = 'draft') DESC, v.version DESC`) as VersionRow[];
      return rows.map((row): CurrentVersion => ({ ...toVersion(row), changeSetStatus: row.change_set_status === "draft" ? "draft" : "applied" }));
    },

    async getDraft(connectionId) {
      const rows = (await sql`
        SELECT * FROM transform_change_set
        WHERE connection_id = ${connectionId} AND status = 'draft' AND NOT disabled`) as ChangeSetRow[];
      return (await withVersions(sql, rows))[0] ?? null;
    },

    async listApplied(connectionId) {
      const rows = (await sql`
        SELECT * FROM transform_change_set
        WHERE connection_id = ${connectionId} AND status = 'applied' AND NOT disabled
        ORDER BY applied_at DESC`) as ChangeSetRow[];
      return withVersions(sql, rows);
    },

    async saveDraft(draft, now) {
      try {
        return await sql.begin(async (tx) => {
          const [row] = (await tx`
            INSERT INTO transform_change_set
              (user_id, connection_id, target_schema, target_table, target_column, issue_ids, summary, status, created_at)
            VALUES (${draft.userId}, ${draft.connectionId}, ${draft.target.schema}, ${draft.target.table},
              ${draft.target.column ?? null},
              ARRAY(SELECT jsonb_array_elements_text(${JSON.stringify(draft.issueIds)}::text::jsonb)),
              ${draft.summary}, 'draft', ${now})
            RETURNING *`) as ChangeSetRow[];
          if (row === undefined) throw new Error("The change set was not saved");
          for (const table of draft.tables) {
            // Version numbers count up per table across every change set, so they are never reused.
            await tx`
              INSERT INTO virtual_table_version
                (change_set_id, connection_id, schema_name, table_name, mode, version, sql_template, compiled_sql, columns, primary_key, created_at)
              SELECT ${row.uuid}, ${draft.connectionId}, ${table.schema}, ${table.table}, ${table.mode},
                coalesce(max(version), 0) + 1, ${table.sqlTemplate}, ${table.compiledSql},
                ${JSON.stringify(table.columns)}::text::jsonb, ${JSON.stringify(table.primaryKey)}::text::jsonb, ${now}
              FROM virtual_table_version
              WHERE connection_id = ${draft.connectionId} AND schema_name = ${table.schema} AND table_name = ${table.table}`;
          }
          const [saved] = await withVersions(tx, [row]);
          if (saved === undefined) throw new Error("The change set was not saved");
          return saved;
        });
      } catch (error) {
        if (isDraftConflict(error)) throw new HttpError(409, "draft_pending", "This warehouse already has a draft: approve or roll it back first");
        throw error;
      }
    },

    approveDraft(connectionId, now) {
      return sql.begin(async (tx) => {
        const draft = await draftRow(tx, connectionId);
        if (draft === undefined) return null;
        const [row] = (await tx`
          UPDATE transform_change_set SET status = 'applied', applied_at = ${now}
          WHERE uuid = ${draft.uuid} RETURNING *`) as ChangeSetRow[];
        return row === undefined ? null : ((await withVersions(tx, [row]))[0] ?? null);
      });
    },

    rollback(connectionId, now) {
      return sql.begin(async (tx): Promise<RollbackResult | null> => {
        const db = tx as unknown as SQL;
        const draft = await draftRow(db, connectionId);
        if (draft !== undefined) {
          const [row] = (await tx`UPDATE transform_change_set SET status = 'discarded' WHERE uuid = ${draft.uuid} RETURNING *`) as ChangeSetRow[];
          const changeSet = row === undefined ? undefined : (await withVersions(db, [row]))[0];
          return changeSet === undefined ? null : { changeSet, action: "discarded" };
        }
        const [latest] = (await tx`
          SELECT * FROM transform_change_set
          WHERE connection_id = ${connectionId} AND status = 'applied' AND NOT disabled
          ORDER BY applied_at DESC LIMIT 1 FOR UPDATE`) as ChangeSetRow[];
        if (latest === undefined) return null;
        const [row] = (await tx`
          UPDATE transform_change_set SET status = 'rolled_back', rolled_back_at = ${now}
          WHERE uuid = ${latest.uuid} RETURNING *`) as ChangeSetRow[];
        const changeSet = row === undefined ? undefined : (await withVersions(db, [row]))[0];
        return changeSet === undefined ? null : { changeSet, action: "rolled_back" };
      });
    },

    async reset(connectionId, now) {
      const rows = (await sql`
        UPDATE transform_change_set SET disabled = true, disabled_at = ${now}
        WHERE connection_id = ${connectionId} AND NOT disabled
        RETURNING uuid`) as { uuid: string }[];
      return rows.length;
    },

    close() {
      return sql.close();
    },
  };
}

/**
 * Storage contract for quality results in the data-wizard database. The
 * evaluator and handlers depend only on this interface; the Postgres version
 * is `postgres-quality-repository.ts`, and unit tests use an in-memory one.
 */
import type { ResultsQuery } from "../validation.ts";
import type { Issue, NewIssue, StoredColumnQuality } from "../types.ts";

/** One column's new issues. */
export interface SaveColumn {
  column: string;
  issues: NewIssue[];
}

/** Everything one evaluation saves. */
export interface SaveEvaluation {
  connectionId: string;
  /** The connection's owner. */
  userId: string;
  schema: string;
  table: string;
  evaluatedAt: Date;
  columns: SaveColumn[];
}

/** Quality result storage. */
export interface QualityRepository {
  /** True when the database answers. Never rejects. */
  ping(): Promise<boolean>;
  /**
   * Saves one evaluation, all or nothing. For each column: its active issues
   * become `stale`; the new issues are inserted as `active`, except those
   * whose `issueId` is already `hidden` or `resolved` for that column; and the
   * column's evaluation time is recorded (even with no issues).
   * @returns The active issues now stored, by column.
   */
  saveEvaluation(input: SaveEvaluation): Promise<Map<string, Issue[]>>;
  /**
   * Lists evaluated columns for a connection, with their issues.
   * @param connectionId - Warehouse connection UUID.
   * @param query - Optional schema/table filter; `includeStale` adds stale issues.
   */
  listResults(connectionId: string, query: ResultsQuery): Promise<StoredColumnQuality[]>;
}

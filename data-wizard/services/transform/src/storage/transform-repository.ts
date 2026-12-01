/**
 * Storage contract for change sets and virtual table versions. The handlers
 * and the fixer depend only on this; `postgres-transform-repository.ts`
 * implements it with Bun.sql, and unit tests use an in-memory copy.
 *
 * Rules every implementation follows:
 * - disabled change sets (Reset) are ignored everywhere;
 * - the current virtual tables are, per table, the draft (when included) or
 *   else the newest applied version;
 * - version numbers count up per (connection, schema, table) and are never reused;
 * - one live draft per connection.
 */
import type { CurrentVersion, NewDraft, StoredChangeSet } from "../types.ts";

/** What a rollback did. */
export interface RollbackResult {
  changeSet: StoredChangeSet;
  /** `discarded`: the draft was dropped. `rolled_back`: the latest applied change set was undone. */
  action: "discarded" | "rolled_back";
}

/** Reads and writes transforms in data-wizard. */
export interface TransformRepository {
  /** True when the database answers. Never rejects. */
  ping(): Promise<boolean>;
  /**
   * The current virtual tables of a connection.
   * @param connectionId - Warehouse connection UUID.
   * @param includeDraft - Lay the pending draft over the applied versions.
   */
  currentVersions(connectionId: string, includeDraft: boolean): Promise<CurrentVersion[]>;
  /** The connection's live draft, or `null`. */
  getDraft(connectionId: string): Promise<StoredChangeSet | null>;
  /** The connection's applied change sets, newest first. */
  listApplied(connectionId: string): Promise<StoredChangeSet[]>;
  /**
   * Saves a draft and its versions in one transaction, numbering each version.
   * @throws {HttpError} `409 draft_pending` when the connection already has a live draft.
   */
  saveDraft(draft: NewDraft, now: Date): Promise<StoredChangeSet>;
  /** Applies the live draft; `null` when there is none. */
  approveDraft(connectionId: string, now: Date): Promise<StoredChangeSet | null>;
  /** Discards the live draft, or else rolls back the latest applied change set; `null` when there is neither. */
  rollback(connectionId: string, now: Date): Promise<RollbackResult | null>;
  /** Marks every change set of the connection disabled. Returns how many were. */
  reset(connectionId: string, now: Date): Promise<number>;
  /** Closes connections. */
  close(): Promise<void>;
}

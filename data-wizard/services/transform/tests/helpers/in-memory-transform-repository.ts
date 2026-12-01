/**
 * An in-memory TransformRepository with the same rules as the Postgres one
 * (checked by tests/integration/postgres-transform-repository.test.ts), for unit tests.
 */
import { HttpError } from "../../src/http.ts";
import type { RollbackResult, TransformRepository } from "../../src/storage/transform-repository.ts";
import type { CurrentVersion, StoredChangeSet, StoredVersion } from "../../src/types.ts";

/** The in-memory repository, with its data exposed for assertions. */
export interface InMemoryTransformRepository extends TransformRepository {
  changeSets: StoredChangeSet[];
  /** saveDraft calls. */
  saveCalls: number;
  /** When set, the next saveDraft rejects with this. */
  failNextSave: Error | null;
}

/** Creates an empty in-memory repository. */
export function createInMemoryTransformRepository(): InMemoryTransformRepository {
  let ids = 0;
  /** A fresh UUID-shaped id. */
  const nextId = (): string => `00000000-0000-4000-8000-${(ids += 1).toString(16).padStart(12, "0")}`;
  /** Copies a change set so callers can't change the store. */
  const copy = (changeSet: StoredChangeSet): StoredChangeSet => structuredClone(changeSet);
  /**
   * The live (not disabled) change sets of a connection.
   * @param connectionId - Connection.
   */
  const live = (connectionId: string): StoredChangeSet[] =>
    repository.changeSets.filter((c) => c.connectionId === connectionId && !c.disabled);
  /**
   * The live draft of a connection.
   * @param connectionId - Connection.
   */
  const draftOf = (connectionId: string): StoredChangeSet | undefined => live(connectionId).find((c) => c.status === "draft");

  const repository: InMemoryTransformRepository = {
    changeSets: [],
    saveCalls: 0,
    failNextSave: null,

    ping: () => Promise.resolve(true),

    currentVersions(connectionId, includeDraft) {
      const current = new Map<string, CurrentVersion>();
      // Newest applied versions first, then the draft over them.
      for (const changeSet of live(connectionId).filter((c) => c.status === "applied")) {
        for (const version of changeSet.versions) {
          const key = `${version.schema}.${version.table}`;
          const existing = current.get(key);
          if (existing === undefined || existing.version < version.version) current.set(key, { ...version, changeSetStatus: "applied" });
        }
      }
      const draft = draftOf(connectionId);
      if (includeDraft && draft !== undefined) {
        for (const version of draft.versions) current.set(`${version.schema}.${version.table}`, { ...version, changeSetStatus: "draft" });
      }
      return Promise.resolve(structuredClone([...current.values()].sort((a, b) => `${a.schema}.${a.table}`.localeCompare(`${b.schema}.${b.table}`))));
    },

    getDraft(connectionId) {
      const draft = draftOf(connectionId);
      return Promise.resolve(draft === undefined ? null : copy(draft));
    },

    listApplied(connectionId) {
      const applied = live(connectionId)
        .filter((c) => c.status === "applied")
        .sort((a, b) => (b.appliedAt?.getTime() ?? 0) - (a.appliedAt?.getTime() ?? 0));
      return Promise.resolve(applied.map(copy));
    },

    saveDraft(draft, now) {
      repository.saveCalls += 1;
      if (repository.failNextSave !== null) {
        const error = repository.failNextSave;
        repository.failNextSave = null;
        return Promise.reject(error);
      }
      if (draftOf(draft.connectionId) !== undefined) {
        return Promise.reject(new HttpError(409, "draft_pending", "This warehouse already has a draft: approve or roll it back first"));
      }
      const changeSetId = nextId();
      const versions: StoredVersion[] = draft.tables.map((table) => {
        const previous = repository.changeSets
          .filter((c) => c.connectionId === draft.connectionId)
          .flatMap((c) => c.versions)
          .filter((v) => v.schema === table.schema && v.table === table.table)
          .map((v) => v.version);
        return {
          id: nextId(),
          changeSetId,
          connectionId: draft.connectionId,
          ...table,
          version: Math.max(0, ...previous) + 1,
          createdAt: now,
        };
      });
      const changeSet: StoredChangeSet = {
        id: changeSetId,
        userId: draft.userId,
        connectionId: draft.connectionId,
        targetSchema: draft.target.schema,
        targetTable: draft.target.table,
        targetColumn: draft.target.column ?? null,
        issueIds: [...draft.issueIds],
        summary: draft.summary,
        status: "draft",
        disabled: false,
        createdAt: now,
        appliedAt: null,
        rolledBackAt: null,
        versions,
      };
      repository.changeSets.push(changeSet);
      return Promise.resolve(copy(changeSet));
    },

    approveDraft(connectionId, now) {
      const draft = draftOf(connectionId);
      if (draft === undefined) return Promise.resolve(null);
      draft.status = "applied";
      draft.appliedAt = now;
      return Promise.resolve(copy(draft));
    },

    rollback(connectionId, now): Promise<RollbackResult | null> {
      const draft = draftOf(connectionId);
      if (draft !== undefined) {
        draft.status = "discarded";
        return Promise.resolve({ changeSet: copy(draft), action: "discarded" });
      }
      const [latest] = live(connectionId)
        .filter((c) => c.status === "applied")
        .sort((a, b) => (b.appliedAt?.getTime() ?? 0) - (a.appliedAt?.getTime() ?? 0));
      if (latest === undefined) return Promise.resolve(null);
      latest.status = "rolled_back";
      latest.rolledBackAt = now;
      return Promise.resolve({ changeSet: copy(latest), action: "rolled_back" });
    },

    reset(connectionId) {
      const changeSets = live(connectionId);
      for (const changeSet of changeSets) changeSet.disabled = true;
      return Promise.resolve(changeSets.length);
    },

    close: () => Promise.resolve(),
  };
  return repository;
}

/**
 * In-memory TransformClient for development and tests. A fix creates a draft
 * that replaces the target table with `<table>_virtual` (same columns; text
 * values trimmed and title-cased), and approve, rollback, and reset follow the
 * service's rules. `virtualTablesFor` feeds the mock warehouse client's
 * `view=virtual`.
 */
import { DEMO_ROWS, DEMO_SCHEMAS } from "../warehouse/mock-warehouse-client.ts";
import type { MockVirtualTable } from "../warehouse/mock-warehouse-client.ts";
import { TransformServiceError } from "./errors.ts";
import type { ChangeHistory, ChangeSet, TransformClient } from "./types.ts";

/** The mock client, with test switches. */
export interface MockTransformClient extends TransformClient {
  /** The current virtual tables of a connection (applied, plus the draft), for the mock warehouse. */
  virtualTablesFor: (warehouseConnectionId: string) => MockVirtualTable[];
  /** Milliseconds `fix` waits before answering (default 0). */
  delayMs: number;
  /** When set, the next `fix` rejects with this. */
  failNext: TransformServiceError | null;
  /** Every file `exportTransforms` produced. */
  exports: string[];
}

/**
 * Title-cases trimmed text (the mock "fix").
 * @param value - A cell value.
 */
function fixValue(value: unknown): unknown {
  if (typeof value !== "string") return value;
  return value.trim().toLowerCase().replace(/\b\w/g, (char) => char.toUpperCase());
}

/**
 * True for the mock client (which can feed the mock warehouse).
 * @param client - Any transform client.
 */
export function isMockTransformClient(client: TransformClient): client is MockTransformClient {
  return "virtualTablesFor" in client;
}

/** Creates the mock client. */
export function createMockTransformClient(): MockTransformClient {
  // Change sets per connection, oldest first.
  const store = new Map<string, ChangeSet[]>();
  let ids = 0;
  /**
   * The live change sets of a connection.
   * @param id - Connection id.
   */
  const changeSets = (id: string): ChangeSet[] => {
    let list = store.get(id);
    if (list === undefined) {
      list = [];
      store.set(id, list);
    }
    return list;
  };
  /**
   * The draft of a connection.
   * @param id - Connection id.
   */
  const draftOf = (id: string): ChangeSet | undefined => changeSets(id).find((c) => c.status === "draft");
  /**
   * Applied change sets, newest first.
   * @param id - Connection id.
   */
  const appliedOf = (id: string): ChangeSet[] => changeSets(id).filter((c) => c.status === "applied").reverse();

  const client: MockTransformClient = {
    delayMs: 0,
    failNext: null,
    exports: [],

    virtualTablesFor(id) {
      const tables = new Map<string, MockVirtualTable>();
      // Oldest applied first, so newer versions overwrite; then the draft.
      const draft = draftOf(id);
      for (const changeSet of [...appliedOf(id).reverse(), ...(draft ? [draft] : [])]) {
        for (const table of changeSet.tables) {
          const base = table.virtualOf ?? table.name;
          const rows = (DEMO_ROWS[`${table.schema}.${base}`] ?? []).map((row) =>
            Object.fromEntries(Object.entries(row).map(([key, value]) => [key, fixValue(value)])),
          );
          tables.set(`${table.schema}.${table.name}`, {
            schema: table.schema,
            name: table.name,
            virtualOf: table.virtualOf,
            origin: changeSet.status === "draft" ? "draft" : "applied",
            columns: table.columns,
            primaryKey: table.primaryKey,
            rows,
          });
        }
      }
      return [...tables.values()];
    },

    checkHealth() {
      return Promise.resolve({
        status: "ok",
        database: "ok",
        usersService: "ok",
        warehouseService: "ok",
        dataQualityService: "ok",
        agentService: "ok",
      });
    },

    async fix(target) {
      if (client.delayMs > 0) await new Promise((resolve) => setTimeout(resolve, client.delayMs));
      if (client.failNext !== null) {
        const error = client.failNext;
        client.failNext = null;
        throw error;
      }
      if (draftOf(target.warehouseConnectionId)) {
        throw new TransformServiceError(409, "draft_pending", "This warehouse already has a draft: approve or roll it back first");
      }
      const table = DEMO_SCHEMAS.find((s) => s.name === target.schema)?.tables.find((t) => t.name === target.table);
      if (!table) throw new TransformServiceError(404, "not_found", "Table not found");
      const previous = changeSets(target.warehouseConnectionId).filter((c) => c.tables.some((t) => t.virtualOf === target.table)).length;
      ids += 1;
      const changeSet: ChangeSet = {
        changeSetId: `00000000-0000-4000-8000-${ids.toString(16).padStart(12, "0")}`,
        warehouseConnectionId: target.warehouseConnectionId,
        target: { schema: target.schema, table: target.table, column: target.column ?? null },
        issueIds: ["status_synonymous_values"],
        summary: `Values in ${target.schema}.${target.table} are trimmed and use one spelling.`,
        status: "draft",
        tables: [
          {
            schema: target.schema,
            name: `${target.table}_virtual`,
            virtualOf: target.table,
            mode: "replace",
            version: previous + 1,
            columns: table.columns.map((column) => ({ name: column.name, type: column.type })),
            primaryKey: table.columns.filter((column) => column.primaryKey).map((column) => column.name),
          },
        ],
        createdAt: new Date().toISOString(),
        appliedAt: null,
        rolledBackAt: null,
      };
      changeSets(target.warehouseConnectionId).push(changeSet);
      return structuredClone(changeSet);
    },

    getChanges(id) {
      const history: ChangeHistory = { draft: draftOf(id) ?? null, applied: appliedOf(id) };
      return Promise.resolve(structuredClone(history));
    },

    approve(id) {
      return Promise.resolve().then(() => {
        const draft = draftOf(id);
        if (!draft) throw new TransformServiceError(409, "no_draft", "There is no draft to approve");
        draft.status = "applied";
        draft.appliedAt = new Date().toISOString();
        return structuredClone(draft);
      });
    },

    rollback(id) {
      return Promise.resolve().then(() => {
        const draft = draftOf(id);
        if (draft) {
          draft.status = "discarded";
          return structuredClone(draft);
        }
        const [latest] = appliedOf(id);
        if (!latest) throw new TransformServiceError(409, "nothing_to_roll_back", "There is nothing to roll back");
        latest.status = "rolled_back";
        latest.rolledBackAt = new Date().toISOString();
        return structuredClone(latest);
      });
    },

    reset(id) {
      store.set(id, []);
      return Promise.resolve();
    },

    exportTransforms(id, format) {
      return Promise.resolve().then(() => {
        if (appliedOf(id).length === 0) throw new TransformServiceError(409, "nothing_to_export", "There are no approved transforms to export");
        const fileName = format === "sql" ? "data-wizard-transforms.sql" : "data_wizard_transforms.tar.gz";
        client.exports.push(fileName);
        return { fileName, content: new Blob(["-- mock export"]) };
      });
    },
  };
  return client;
}

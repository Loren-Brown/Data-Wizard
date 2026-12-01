/** The Postgres transform repository on the real data-wizard database (transform service plan). */
import { afterAll, beforeAll, beforeEach, describe, expect, test } from "bun:test";
import type { SQL } from "bun";
import { HttpError } from "../../src/http.ts";
import { createPostgresTransformRepository, type PostgresTransformRepository } from "../../src/storage/postgres-transform-repository.ts";
import type { NewDraft, NewVersion } from "../../src/types.ts";
import { config, createTempConnection, deleteTempUsers, openAdminConnection, requireDatabase } from "../helpers/integration-helpers.ts";

let admin: SQL;
let repository: PostgresTransformRepository;
let connectionId = "";
let userId = "";

beforeAll(async () => {
  admin = openAdminConnection();
  await requireDatabase(admin);
  repository = createPostgresTransformRepository(config.database);
});

beforeEach(async () => {
  ({ connectionId, userId } = await createTempConnection(admin));
});

afterAll(async () => {
  await deleteTempUsers(admin);
  await repository.close();
  await admin.close();
});

/**
 * Builds a table of a draft.
 * @param overrides - Fields to change.
 */
function table(overrides: Partial<NewVersion> = {}): NewVersion {
  return {
    schema: "employee",
    table: "messy",
    mode: "replace",
    sqlTemplate: "SELECT 1 AS a FROM {{ source('employee', 'messy') }}",
    compiledSql: 'SELECT 1 AS a FROM "employee"."messy"',
    columns: [{ name: "a", type: "integer" }],
    primaryKey: ["a"],
    ...overrides,
  };
}

/**
 * Builds a draft for the temporary connection.
 * @param tables - Its tables.
 */
function draft(tables: NewVersion[] = [table()]): NewDraft {
  return {
    userId,
    connectionId,
    target: { warehouseConnectionId: connectionId, schema: "employee", table: "messy", column: "status" },
    issueIds: ["status_synonymous_values"],
    summary: "Status values are consistent.",
    tables,
  };
}

/** A clock that moves one second per call. */
let tick = 0;
const now = (): Date => new Date(Date.UTC(2026, 10, 30, 8, 0, (tick += 1)));

describe("drafts", () => {
  test("a saved draft round-trips with its versions, issue ids, and jsonb columns", async () => {
    const saved = await repository.saveDraft(draft([table(), table({ table: "employee_skills", mode: "new", primaryKey: [] })]), now());
    expect(saved).toMatchObject({ status: "draft", issueIds: ["status_synonymous_values"], targetColumn: "status", disabled: false });
    expect(saved.versions.map((v) => [v.table, v.mode, v.version, v.columns, v.primaryKey])).toEqual([
      ["employee_skills", "new", 1, [{ name: "a", type: "integer" }], []],
      ["messy", "replace", 1, [{ name: "a", type: "integer" }], ["a"]],
    ]);
    expect((await repository.getDraft(connectionId))?.id).toBe(saved.id);
  });

  test("a second draft is 409 draft_pending", async () => {
    await repository.saveDraft(draft(), now());
    try {
      await repository.saveDraft(draft(), now());
      throw new Error("Expected a rejection");
    } catch (error) {
      expect(error).toBeInstanceOf(HttpError);
      expect((error as HttpError).code).toBe("draft_pending");
    }
  });

  test("currentVersions: the draft only when included", async () => {
    await repository.saveDraft(draft(), now());
    expect(await repository.currentVersions(connectionId, false)).toEqual([]);
    expect((await repository.currentVersions(connectionId, true)).map((v) => [v.table, v.changeSetStatus])).toEqual([["messy", "draft"]]);
  });
});

describe("approve, edit in place, rollback, reset", () => {
  test("approve applies the draft; a second fix is version 2 and wins; rollback undoes the latest", async () => {
    await repository.saveDraft(draft(), now());
    const first = await repository.approveDraft(connectionId, now());
    expect(first?.status).toBe("applied");
    expect(await repository.approveDraft(connectionId, now())).toBeNull();

    await repository.saveDraft(draft([table({ sqlTemplate: "SELECT 2 AS a" })]), now());
    await repository.approveDraft(connectionId, now());
    const current = await repository.currentVersions(connectionId, false);
    expect(current.map((v) => [v.version, v.sqlTemplate])).toEqual([[2, "SELECT 2 AS a"]]);
    expect((await repository.listApplied(connectionId)).map((c) => c.versions[0]?.version)).toEqual([2, 1]);

    const undone = await repository.rollback(connectionId, now());
    expect(undone?.action).toBe("rolled_back");
    expect((await repository.currentVersions(connectionId, false)).map((v) => v.version)).toEqual([1]);
    await repository.rollback(connectionId, now());
    expect(await repository.currentVersions(connectionId, false)).toEqual([]);
    expect(await repository.rollback(connectionId, now())).toBeNull();
  });

  test("rollback with a draft discards the draft and leaves the applied version", async () => {
    await repository.saveDraft(draft(), now());
    await repository.approveDraft(connectionId, now());
    await repository.saveDraft(draft([table({ sqlTemplate: "SELECT 2 AS a" })]), now());
    const result = await repository.rollback(connectionId, now());
    expect(result?.action).toBe("discarded");
    expect(await repository.getDraft(connectionId)).toBeNull();
    expect((await repository.currentVersions(connectionId, true)).map((v) => v.version)).toEqual([1]);
    // A discarded draft's version number is never reused.
    const next = await repository.saveDraft(draft(), now());
    expect(next.versions[0]?.version).toBe(3);
  });

  test("reset disables everything: nothing current, a new draft allowed, rows kept", async () => {
    await repository.saveDraft(draft(), now());
    await repository.approveDraft(connectionId, now());
    await repository.saveDraft(draft(), now());
    expect(await repository.reset(connectionId, now())).toBe(2);
    expect(await repository.currentVersions(connectionId, true)).toEqual([]);
    expect(await repository.listApplied(connectionId)).toEqual([]);
    await repository.saveDraft(draft(), now());
    const [kept] = (await admin`SELECT count(*)::int AS count FROM transform_change_set WHERE connection_id = ${connectionId}`) as { count: number }[];
    expect(kept?.count).toBe(3);
  });

  test("deleting the connection deletes its change sets and versions", async () => {
    await repository.saveDraft(draft(), now());
    await admin`DELETE FROM warehouse_connections WHERE uuid = ${connectionId}`;
    const [left] = (await admin`SELECT count(*)::int AS count FROM virtual_table_version WHERE connection_id = ${connectionId}`) as { count: number }[];
    expect(left?.count).toBe(0);
  });
});

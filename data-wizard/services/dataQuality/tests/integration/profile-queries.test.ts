/**
 * Runs the profiling queries against real Postgres (data-wizard), wrapped the
 * way the agent's getData tool wraps them, on a temporary table with awkward
 * names and mixed types (speed-up plan).
 */
import { afterAll, beforeAll, expect, test } from "bun:test";
import type { SQL } from "bun";
import { buildAggregateQuery, buildTopValuesQuery } from "../../src/prompts/build-queries.ts";
import { openAdminConnection, requireDatabase } from "../helpers/integration-helpers.ts";

let admin: SQL;

const TABLE = 'Odd "Table"';
const COLUMNS = ['Say "hi"', "select", "Join Date", "tags", "note"];

beforeAll(async () => {
  admin = openAdminConnection();
  await requireDatabase(admin);
});

afterAll(async () => {
  await admin.close();
});

/**
 * Creates the temporary table in a transaction, runs a query wrapped like
 * getData, and rolls back.
 * @param query - Query to run.
 */
async function runOnTempTable(query: string): Promise<Record<string, unknown>[]> {
  let rows: Record<string, unknown>[] = [];
  await admin
    .begin(async (tx) => {
      await tx.unsafe(`CREATE TEMP TABLE "Odd ""Table""" (
        "Say ""hi""" text, "select" integer, "Join Date" date, "tags" jsonb, "note" text) ON COMMIT DROP`);
      await tx.unsafe(`INSERT INTO "Odd ""Table""" VALUES
        ('O''Brien', 1, '2020-01-02', '["x"]', ''),
        ('O''Brien', 2, NULL, '["x"]', '   '),
        (NULL, 2, '2021-03-04', NULL, 'ok')`);
      rows = await tx.unsafe(`SELECT * FROM (\n${query}\n) AS q LIMIT 200`);
      throw new Error("rollback");
    })
    .catch((error: unknown) => {
      if ((error as Error).message !== "rollback") throw error;
    });
  return rows;
}

test("the aggregate query returns one row per column with rows, nulls, blanks and distinct values", async () => {
  const rows = await runOnTempTable(buildAggregateQuery("pg_temp", TABLE, COLUMNS));
  // Bun returns Postgres bigint counts as strings.
  const byColumn = new Map(rows.map((row) => [row.column, row]));
  expect(byColumn.size).toBe(COLUMNS.length);
  expect(byColumn.get('Say "hi"')).toMatchObject({ rows: "3", nulls: "1", blanks: "0", distinct: "1" });
  expect(byColumn.get("select")).toMatchObject({ nulls: "0", distinct: "2" });
  expect(byColumn.get("Join Date")).toMatchObject({ nulls: "1", distinct: "2" });
  expect(byColumn.get("tags")).toMatchObject({ nulls: "1", distinct: "1" });
  expect(byColumn.get("note")).toMatchObject({ nulls: "0", blanks: "2", distinct: "3" });
});

test("the top-values query returns each column's most common values with counts, cut to length", async () => {
  const rows = await runOnTempTable(buildTopValuesQuery("pg_temp", TABLE, COLUMNS, { topValues: 1, valueChars: 3 }));
  const top = new Map(rows.map((row) => [row.column, row.top]));
  expect(top.get('Say "hi"')).toEqual([{ value: "O'B", count: 2 }]);
  expect(top.get("select")).toEqual([{ value: "2", count: 2 }]);
  expect(top.get("tags")).toEqual([{ value: '["x', count: 2 }]);
  expect(top.has("missing")).toBe(false);
});

/** Tests for the warehouse tool functions (agent plan cases 24–25). */
import { describe, expect, test } from "bun:test";
import { getData, getTableSchema, truncate, type ToolContext } from "../../src/mcp/tools.ts";
import { QueryError } from "../../src/sql-runner.ts";
import { CONNECTION, createFakeSqlRunner, createFakeWarehouseClient, DESCRIPTION } from "../helpers/fakes.ts";

/**
 * Builds a tool context around fakes.
 * @param maxChars - Output limit.
 */
function context(maxChars = 20_000) {
  const warehouse = createFakeWarehouseClient();
  const sql = createFakeSqlRunner();
  const ctx: ToolContext = {
    address: CONNECTION.address,
    loadDescription: () => warehouse.describe(CONNECTION.id),
    sql,
    maxChars,
  };
  return { ctx, warehouse, sql };
}

describe("getTableSchema", () => {
  test("returns the table's columns and kind", async () => {
    const { ctx } = context();
    const output = JSON.parse(await getTableSchema(ctx, { schema: "movie", table: "ratings" })) as {
      columns: { name: string }[];
      kind: string;
    };
    expect(output.kind).toBe("table");
    expect(output.columns.map((column) => column.name)).toEqual(["user_id", "movie_id", "rating"]);
  });

  test("matches mixed-case names exactly", async () => {
    const { ctx } = context();
    expect(await getTableSchema(ctx, { schema: "Mixed Case", table: "Odd Table" })).toContain('"kind": "view"');
    expect(await getTableSchema(ctx, { schema: "mixed case", table: "odd table" })).toStartWith("Table not found");
  });

  test("24. an unknown table returns 'not found' text listing the tables", async () => {
    const { ctx } = context();
    const output = await getTableSchema(ctx, { schema: "movie", table: "nope" });
    expect(output).toContain("Table not found: movie.nope");
    expect(output).toContain("movie.ratings");
  });

  test("24. the warehouse service being down returns error text", async () => {
    const { ctx, warehouse } = context();
    warehouse.down = true;
    expect(await getTableSchema(ctx, { schema: "movie", table: "ratings" })).toContain(
      "Could not read the warehouse schema: Warehouse service unavailable",
    );
  });
});

describe("getData", () => {
  test("runs the query against the session's address and returns rows as JSON", async () => {
    const { ctx, sql } = context();
    const output = JSON.parse(await getData(ctx, { sql: "SELECT count(*) FROM movie.ratings" })) as unknown;
    expect(output).toEqual({ columns: ["count"], rowCount: 1, truncated: false, rows: [{ count: 42 }] });
    expect(sql.calls).toEqual([[CONNECTION.address, "SELECT count(*) FROM movie.ratings"]]);
  });

  test("25. bigint and binary values are JSON-safe", async () => {
    const { ctx, sql } = context();
    sql.result = { columns: ["n", "b"], rows: [{ n: 9007199254740993n, b: new Uint8Array([1, 255]) }], truncated: false };
    const output = await getData(ctx, { sql: "SELECT 1" });
    expect(output).toContain('"n":"9007199254740993"');
    expect(output).toContain('"b":"\\\\x01ff"');
  });

  test("25. output is truncated to the character limit, and says so", async () => {
    const { ctx, sql } = context(200);
    sql.result = { columns: ["v"], rows: Array.from({ length: 100 }, (_, i) => ({ v: `row ${String(i)}` })), truncated: true };
    const output = await getData(ctx, { sql: "SELECT v" });
    expect(output.length).toBeLessThanOrEqual(200);
    expect(output).toContain("[output truncated to 200 characters]");
  });

  test("25. SQL errors come back as 'Query failed: …' text", async () => {
    const { ctx, sql } = context();
    sql.error = new QueryError('Query failed: relation "nope" does not exist');
    expect(await getData(ctx, { sql: "SELECT * FROM nope" })).toBe('Query failed: relation "nope" does not exist');
  });
});

test("truncate leaves short text alone", () => {
  expect(truncate("short", 100)).toBe("short");
  expect(DESCRIPTION.schemas.length).toBe(2);
});

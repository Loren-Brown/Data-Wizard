/** Bun.sql gateway against the real demo-warehouse (plan cases 13–17). */
import { afterAll, beforeAll, describe, expect, test } from "bun:test";
import { SQL } from "bun";
import { HttpError } from "../../src/http.ts";
import { createSqlWarehouseGateway, runReadOnly } from "../../src/gateway/sql-warehouse-gateway.ts";
import type { Schema, Table } from "../../src/types.ts";
import { config, DEMO_ADDRESS, requireWarehouse } from "../helpers/integration-helpers.ts";

const gateway = createSqlWarehouseGateway(config.warehouse);

beforeAll(requireWarehouse);
afterAll(() => gateway.close());

/**
 * Finds a table in a description.
 * @param schemas - Description.
 * @param schema - Schema name.
 * @param table - Table name.
 */
function findTable(schemas: Schema[], schema: string, table: string): Table {
  const found = schemas.find((entry) => entry.name === schema)?.tables.find((entry) => entry.name === table);
  if (!found) throw new Error(`${schema}.${table} not in description`);
  return found;
}

/**
 * Awaits a promise expected to reject and returns the error.
 * @param promise - The call.
 */
async function rejection(promise: Promise<unknown>): Promise<unknown> {
  try {
    await promise;
  } catch (error) {
    return error;
  }
  throw new Error("Expected a rejection");
}

describe("describe", () => {
  test("13. lists employee, movie, and olympic with their 7 tables, and no system schemas", async () => {
    const schemas = await gateway.describe(DEMO_ADDRESS);
    expect(schemas.map((schema) => schema.name)).toEqual(["employee", "movie", "olympic"]);
    expect(schemas.map((schema) => schema.tables.map((table) => table.name))).toEqual([
      ["messy_employee_dataset"],
      ["links", "movies", "ratings", "tags"],
      ["athlete_events", "noc_regions"],
    ]);
  });

  test("13. maps column types, nullability, primary keys, and column order", async () => {
    const schemas = await gateway.describe(DEMO_ADDRESS);
    const movies = findTable(schemas, "movie", "movies");
    expect(movies.kind).toBe("table");
    expect(movies.columns).toEqual([
      { name: "movie_id", type: "integer", nullable: false, primaryKey: true },
      { name: "title", type: "text", nullable: true, primaryKey: false },
      { name: "genres", type: "text", nullable: true, primaryKey: false },
    ]);
    const salary = findTable(schemas, "employee", "messy_employee_dataset").columns.find((c) => c.name === "salary");
    expect(salary?.type).toBe("text");
    const timestamp = findTable(schemas, "movie", "ratings").columns.find((c) => c.name === "timestamp");
    expect(timestamp?.type).toBe("bigint");
  });
});

describe("sample", () => {
  test("14. returns rows with columns in table order", async () => {
    const result = await gateway.sample(DEMO_ADDRESS, { schema: "olympic", table: "noc_regions" }, 5);
    expect(result?.columns).toEqual(["noc", "region", "notes"]);
    expect(result?.rows).toHaveLength(5);
    expect(Object.keys(result?.rows[0] ?? {})).toEqual(["noc", "region", "notes"]);
  });

  test("14. returns numeric and bigint values as strings", async () => {
    const result = await gateway.sample(DEMO_ADDRESS, { schema: "movie", table: "ratings" }, 1);
    const row = result?.rows[0];
    expect(typeof row?.rating).toBe("string");
    expect(typeof row?.timestamp).toBe("string");
    expect(typeof row?.user_id).toBe("number");
  });

  test.each([
    ["movie", "movies; DROP TABLE movie.links"],
    ["movie", '"movies"'],
    ['movie"', "movies"],
    ["Movie", "movies"],
    ["movie", "no_such_table"],
    ["pg_catalog", "pg_authid"],
  ])("15. %j.%j is not found and runs no table query", async (schema, table) => {
    expect(await gateway.sample(DEMO_ADDRESS, { schema, table }, 1)).toBeNull();
  });

  test("15. the movie.links table still exists after the injection attempts", async () => {
    const result = await gateway.sample(DEMO_ADDRESS, { schema: "movie", table: "links" }, 1);
    expect(result?.rows).toHaveLength(1);
  });
});

describe("safety and failures", () => {
  test("16. writes inside the gateway's read-only transaction fail", async () => {
    const sql = new SQL(DEMO_ADDRESS, { max: 1 });
    try {
      const error = await rejection(
        runReadOnly(sql, config.warehouse.statementTimeoutMs, (tx) => tx`CREATE TABLE movie.should_not_exist (a int)`),
      );
      expect((error as { errno?: string }).errno).toBe("25006");
    } finally {
      await sql.close();
    }
  });

  test("17. an unreachable address fails as warehouse_unavailable within the connect timeout", async () => {
    const fast = createSqlWarehouseGateway({ connectTimeoutMs: 2000, statementTimeoutMs: 1000 });
    const started = performance.now();
    try {
      const error = await rejection(fast.describe("postgresql://admin@127.0.0.1:1/demo-warehouse"));
      expect(error).toBeInstanceOf(HttpError);
      expect((error as HttpError).code).toBe("warehouse_unavailable");
      expect((error as HttpError).message).not.toContain("127.0.0.1");
      expect(performance.now() - started).toBeLessThan(5000);
    } finally {
      await fast.close();
    }
  });

  test("17. an unknown database fails as warehouse_unavailable", async () => {
    const error = await rejection(gateway.describe(DEMO_ADDRESS.replace(/\/demo-warehouse$/, "/no-such-db")));
    expect((error as HttpError).code).toBe("warehouse_unavailable");
    expect((error as HttpError).message).toContain("database does not exist");
  });
});

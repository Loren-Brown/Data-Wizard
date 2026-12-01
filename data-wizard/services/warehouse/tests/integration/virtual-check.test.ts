/**
 * The virtual check and virtual queries against the real demo-warehouse
 * (transform service plan). Everything runs read-only; row counts are checked
 * before and after an attempted write.
 */
import { afterAll, beforeAll, describe, expect, test } from "bun:test";
import { SQL } from "bun";
import { createSqlWarehouseGateway } from "../../src/gateway/sql-warehouse-gateway.ts";
import { HttpError } from "../../src/http.ts";
import { config, DEMO_ADDRESS, requireWarehouse } from "../helpers/integration-helpers.ts";

const gateway = createSqlWarehouseGateway(config.warehouse);

beforeAll(requireWarehouse);
afterAll(() => gateway.close());

/** Counts movie.movies rows with a separate connection. */
async function movieCount(): Promise<number> {
  const sql = new SQL(DEMO_ADDRESS, { max: 1 });
  try {
    const [row] = (await sql`SELECT count(*)::int AS count FROM movie.movies`) as { count: number }[];
    return row?.count ?? -1;
  } finally {
    await sql.close();
  }
}

describe("check", () => {
  test("returns each query's column names and types, including for an empty result", async () => {
    const [ok, empty] = await gateway.check(
      DEMO_ADDRESS,
      [
        { name: "ok", sql: 'SELECT t.movie_id, initcap(t.title) AS title, string_to_array(t.genres, \'|\') AS genres FROM "movie"."movies" AS t' },
        { name: "empty", sql: 'SELECT t.movie_id FROM "movie"."movies" AS t WHERE false' },
      ],
      100,
    );
    expect(ok).toEqual({
      name: "ok",
      ok: true,
      columns: [
        { name: "movie_id", type: "integer" },
        { name: "title", type: "text" },
        { name: "genres", type: "text[]" },
      ],
    });
    expect(empty).toEqual({ name: "empty", ok: true, columns: [{ name: "movie_id", type: "integer" }] });
  });

  test("a failing query is reported and doesn't stop the next one (savepoints)", async () => {
    const results = await gateway.check(
      DEMO_ADDRESS,
      [
        { name: "unknown column", sql: 'SELECT t.nope FROM "movie"."movies" AS t' },
        { name: "bad cast on data", sql: 'SELECT t.title::integer AS n FROM "movie"."movies" AS t' },
        { name: "duplicate names", sql: 'SELECT t.movie_id AS a, t.title AS a FROM "movie"."movies" AS t' },
        { name: "fine", sql: 'SELECT count(*) AS n FROM "movie"."movies"' },
      ],
      100,
    );
    expect(results.map((result) => [result.name, result.ok])).toEqual([
      ["unknown column", false],
      ["bad cast on data", false],
      ["duplicate names", false],
      ["fine", true],
    ]);
    expect(results[0]?.error).toContain("nope");
    expect(results[1]?.error).toContain("invalid input syntax for type integer");
    expect(results[2]?.error).toContain("unique alias");
  });

  test("a check can run again right away (prepared statements are cleaned up)", async () => {
    for (let round = 0; round < 3; round += 1) {
      const [result] = await gateway.check(DEMO_ADDRESS, [{ name: "again", sql: "SELECT 1 AS one" }], 1);
      expect(result?.ok).toBe(true);
    }
  });

  test("writes and multi-statement text are rejected, and nothing changes", async () => {
    const before = await movieCount();
    const results = await gateway.check(
      DEMO_ADDRESS,
      [
        { name: "delete", sql: "DELETE FROM movie.movies RETURNING *" },
        { name: "cte write", sql: "WITH d AS (DELETE FROM movie.movies RETURNING *) SELECT * FROM d" },
        { name: "two statements", sql: "SELECT 1; DELETE FROM movie.movies" },
      ],
      10,
    );
    expect(results.every((result) => !result.ok)).toBe(true);
    expect(await movieCount()).toBe(before);
  });
});

describe("query", () => {
  test("runs a virtual SELECT with the row limit", async () => {
    const rows = await gateway.query(DEMO_ADDRESS, 'SELECT t.movie_id, upper(t.title) AS title FROM "movie"."movies" AS t ORDER BY 1', 2);
    expect(rows).toHaveLength(2);
    expect(Object.keys(rows[0] ?? {})).toEqual(["movie_id", "title"]);
  });

  test("a query Postgres rejects is 422 virtual_query_failed with its message", async () => {
    try {
      await gateway.query(DEMO_ADDRESS, 'SELECT t.title::integer FROM "movie"."movies" AS t', 5);
      throw new Error("Expected a rejection");
    } catch (error) {
      expect(error).toBeInstanceOf(HttpError);
      expect((error as HttpError).status).toBe(422);
      expect((error as HttpError).code).toBe("virtual_query_failed");
    }
  });
});

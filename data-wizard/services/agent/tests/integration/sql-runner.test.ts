/**
 * SQL safety tests against the real demo warehouse (agent plan cases 36–38).
 * Needs the Postgres container (./scripts/dev/databases/setup.sh). Nothing
 * is ever changed: every write attempt must fail, and row counts are checked.
 */
import { afterAll, beforeAll, describe, expect, test } from "bun:test";
import { SQL } from "bun";
import { createSqlRunner, QueryError, type SqlRunner } from "../../src/sql-runner.ts";

const ADDRESS = process.env.TEST_WAREHOUSE_ADDRESS ?? "";
const ROW_LIMIT = 50;

let runner: SqlRunner;
let slowRunner: SqlRunner;
let direct: SQL;

/** Row count of movie.links, read outside the runner. */
async function linksCount(): Promise<number> {
  const [row] = (await direct`SELECT count(*)::int AS n FROM movie.links`) as { n: number }[];
  return row?.n ?? -1;
}

/**
 * Runs a query and returns the QueryError it raised.
 * @param query - SQL text.
 * @param on - Runner to use.
 */
async function rejection(query: string, on: SqlRunner = runner): Promise<QueryError> {
  try {
    await on.query(ADDRESS, query);
  } catch (error) {
    if (error instanceof QueryError) return error;
    throw error;
  }
  throw new Error(`Expected the query to fail: ${query}`);
}

beforeAll(async () => {
  if (ADDRESS === "") throw new Error("Set TEST_WAREHOUSE_ADDRESS (see .env.example)");
  direct = new SQL(ADDRESS, { max: 1 });
  try {
    await direct`SELECT 1`;
  } catch (error) {
    throw new Error(`Cannot reach the demo warehouse. Start it with ./scripts/dev/databases/setup.sh.`, { cause: error });
  }
  runner = createSqlRunner({ rowLimit: ROW_LIMIT, statementTimeoutMs: 5000, connectTimeoutMs: 5000 });
  slowRunner = createSqlRunner({ rowLimit: ROW_LIMIT, statementTimeoutMs: 100, connectTimeoutMs: 5000 });
});

afterAll(async () => {
  await runner.close();
  await slowRunner.close();
  await direct.close();
});

describe("read queries", () => {
  test("36. an aggregate works", async () => {
    const result = await runner.query(ADDRESS, "SELECT count(*)::int AS n FROM movie.movies");
    expect(result.columns).toEqual(["n"]);
    expect(Number(result.rows[0]?.n)).toBeGreaterThan(0);
    expect(result.truncated).toBe(false);
  });

  test("36. trailing semicolons and a trailing comment are fine", async () => {
    expect((await runner.query(ADDRESS, "SELECT 1 AS one;  ")).rows).toEqual([{ one: 1 }]);
    expect((await runner.query(ADDRESS, "SELECT 1 AS one -- just checking")).rows).toEqual([{ one: 1 }]);
  });

  test("38. rows are capped at the limit, and truncation is reported", async () => {
    const result = await runner.query(ADDRESS, "SELECT generate_series(1, 10000) AS n");
    expect(result.rows).toHaveLength(ROW_LIMIT);
    expect(result.truncated).toBe(true);
  });

  test("a bad query returns Postgres's message", async () => {
    expect((await rejection("SELECT * FROM movie.no_such_table")).message).toMatch(/^Query failed: .*no_such_table/);
  });
});

describe("37. writes and escapes are rejected, and nothing changes", () => {
  test.each([
    "DELETE FROM movie.links",
    "COMMIT; DROP TABLE movie.links",
    "WITH d AS (DELETE FROM movie.links RETURNING *) SELECT * FROM d",
    "SET default_transaction_read_only = off",
    "CREATE TABLE agent_probe (i int)",
    "SELECT 1; SELECT 2",
    "UPDATE movie.links SET imdb_id = imdb_id",
    "SELECT 1) AS q; DELETE FROM movie.links; SELECT * FROM (SELECT 1",
  ])("%s", async (query) => {
    const before = await linksCount();
    const error = await rejection(query);
    expect(error.message).toStartWith("Query failed:");
    expect(await linksCount()).toBe(before);
  });

  test("an empty query is rejected before reaching the warehouse", async () => {
    expect((await rejection(" ;; ")).message).toBe("Query failed: the query is empty");
  });
});

describe("limits and errors", () => {
  test("38. a slow query is cancelled by the statement timeout", async () => {
    const started = Date.now();
    const error = await rejection("SELECT pg_sleep(5)", slowRunner);
    expect(error.message).toContain("time limit");
    expect(Date.now() - started).toBeLessThan(2000);
  });

  test("an unreachable warehouse is reported without its address", async () => {
    const unreachable = createSqlRunner({ rowLimit: 5, statementTimeoutMs: 1000, connectTimeoutMs: 1000 });
    try {
      await unreachable.query("postgresql://secret-user:secret-pass@127.0.0.1:1/nowhere", "SELECT 1");
      throw new Error("Expected a failure");
    } catch (caught) {
      expect(caught).toBeInstanceOf(QueryError);
      expect((caught as Error).message).not.toContain("secret");
    } finally {
      await unreachable.close();
    }
  });
});

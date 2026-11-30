/** Tests for the mock data quality client. */
import { expect, test } from "bun:test";
import { DEMO_WAREHOUSE } from "../../warehouse/mock-warehouse-client.ts";
import { DataQualityServiceError } from "../errors.ts";
import { createMockDataQualityClient } from "../mock-data-quality-client.ts";

const TARGET = { warehouseConnectionId: DEMO_WAREHOUSE.warehouseConnectionId, schema: "movie", table: "movies" };

test("evaluating a table returns every column and stores the results", async () => {
  const client = createMockDataQualityClient();
  const result = await client.evaluateTable(TARGET);
  expect(result.columns.map((c) => [c.column, c.status])).toEqual([["movie_id", 0], ["title", 0], ["genres", 1.5]]);
  expect((await client.getResults(TARGET)).map((c) => c.column)).toEqual(["movie_id", "title", "genres"]);
  expect(await client.getResults({ ...TARGET, table: "ratings" })).toEqual([]);
});

test("the default red column is capped at 5; a column check covers just that column", async () => {
  const client = createMockDataQualityClient();
  const result = await client.evaluateColumn({ ...TARGET, table: "ratings", column: "rating" });
  expect(result.columns).toHaveLength(1);
  expect(result.columns[0]?.status).toBe(5);
});

test("failNext makes the next evaluate call reject once", async () => {
  const client = createMockDataQualityClient();
  client.failNext = new DataQualityServiceError(502, "x", "down");
  let caught: unknown;
  try {
    await client.evaluateTable(TARGET);
  } catch (error) {
    caught = error;
  }
  expect(caught).toBeInstanceOf(DataQualityServiceError);
  expect((await client.evaluateTable(TARGET)).columns).toHaveLength(3);
});

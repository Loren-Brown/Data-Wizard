/** Tests for the in-memory warehouse client. */
import { describe, expect, test } from "bun:test";
import { ANALYST_SEED, LOREN_SEED } from "../../user/mock-user-client.ts";
import { WarehouseServiceError } from "../http-warehouse-client.ts";
import { createMockWarehouseClient, DEMO_SCHEMAS, DEMO_WAREHOUSE } from "../mock-warehouse-client.ts";

/**
 * Awaits a promise expected to reject and returns the error.
 * @param promise - Promise that should reject.
 */
async function rejection(promise: Promise<unknown>): Promise<unknown> {
  try {
    await promise;
  } catch (error) {
    return error;
  }
  throw new Error("Expected a rejection");
}

describe("createMockWarehouseClient", () => {
  test("Loren has the demo warehouse; other mock users have none", async () => {
    const client = createMockWarehouseClient();
    expect(await client.listWarehouses(LOREN_SEED.userId)).toEqual([DEMO_WAREHOUSE]);
    expect(await client.listWarehouses(ANALYST_SEED.userId)).toEqual([]);
  });

  test("an unknown user rejects with 404", async () => {
    const error = await rejection(createMockWarehouseClient().listWarehouses("nobody"));
    expect(error).toBeInstanceOf(WarehouseServiceError);
    expect(error).toMatchObject({ status: 404 });
  });

  test("describes the fixture schemas", async () => {
    const description = await createMockWarehouseClient().describeWarehouse(DEMO_WAREHOUSE.warehouseConnectionId);
    expect(description).toEqual({ ...DEMO_WAREHOUSE, schemas: DEMO_SCHEMAS });
  });

  test("samples respect the limit and default to 25", async () => {
    const client = createMockWarehouseClient();
    const base = { warehouseConnectionId: DEMO_WAREHOUSE.warehouseConnectionId, schema: "movie", table: "movies" };
    const one = await client.sampleData({ ...base, sampleLimit: 1 });
    expect(one.rows).toHaveLength(1);
    expect(one.columns).toEqual(["movie_id", "title", "genres"]);
    expect((await client.sampleData(base)).sampleLimit).toBe(25);
  });

  test("an unknown table or connection rejects with 404", async () => {
    const client = createMockWarehouseClient();
    const id = DEMO_WAREHOUSE.warehouseConnectionId;
    expect(await rejection(client.sampleData({ warehouseConnectionId: id, schema: "movie", table: "x" }))).toMatchObject({
      status: 404,
    });
    expect(await rejection(client.describeWarehouse("missing"))).toMatchObject({ status: 404 });
  });

  test("returned data are copies", async () => {
    const client = createMockWarehouseClient();
    const first = await client.describeWarehouse(DEMO_WAREHOUSE.warehouseConnectionId);
    first.schemas.length = 0;
    expect((await client.describeWarehouse(DEMO_WAREHOUSE.warehouseConnectionId)).schemas).toHaveLength(1);
  });
});

test("view=virtual lays the transform's virtual tables over the demo schemas (transform service plan)", async () => {
  const client = createMockWarehouseClient(undefined, () => [
    {
      schema: "movie",
      name: "movies_virtual",
      virtualOf: "movies",
      origin: "draft",
      columns: [{ name: "movie_id", type: "integer" }],
      primaryKey: ["movie_id"],
      rows: [{ movie_id: 1 }],
    },
  ]);
  const id = DEMO_WAREHOUSE.warehouseConnectionId;
  const virtual = await client.describeWarehouse(id, "virtual");
  expect(virtual.schemas[0]?.tables.map((t) => [t.name, t.origin])).toEqual([
    ["movies_virtual", "draft"],
    ["ratings", "original"],
  ]);
  expect((await client.describeWarehouse(id)).schemas[0]?.tables.map((t) => t.name)).toEqual(["movies", "ratings"]);
  expect((await client.sampleData({ warehouseConnectionId: id, schema: "movie", table: "movies_virtual", view: "virtual" })).rows).toEqual([{ movie_id: 1 }]);
  // A replaced original is swapped out of the virtual warehouse.
  try {
    await client.sampleData({ warehouseConnectionId: id, schema: "movie", table: "movies", view: "virtual" });
    throw new Error("Expected a rejection");
  } catch (error) {
    expect((error as Error).message).toBe("Table not found");
  }
});

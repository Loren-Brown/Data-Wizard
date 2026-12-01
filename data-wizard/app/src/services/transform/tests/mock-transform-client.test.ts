/** Tests for the mock transform client (transform service plan). */
import { expect, test } from "bun:test";
import { DEMO_WAREHOUSE } from "../../warehouse/mock-warehouse-client.ts";
import { TransformServiceError } from "../errors.ts";
import { createMockTransformClient } from "../mock-transform-client.ts";

const ID = DEMO_WAREHOUSE.warehouseConnectionId;
const TARGET = { warehouseConnectionId: ID, schema: "movie", table: "movies" };

test("a fix makes a draft served as <table>_virtual; approve applies it; rollback undoes it", async () => {
  const client = createMockTransformClient();
  const draft = await client.fix(TARGET);
  expect(draft.tables[0]).toMatchObject({ name: "movies_virtual", virtualOf: "movies", version: 1 });
  expect(client.virtualTablesFor(ID).map((t) => [t.name, t.origin])).toEqual([["movies_virtual", "draft"]]);

  await client.approve(ID);
  expect((await client.getChanges(ID)).applied).toHaveLength(1);
  expect(client.virtualTablesFor(ID)[0]?.origin).toBe("applied");

  await client.rollback(ID);
  expect(client.virtualTablesFor(ID)).toEqual([]);
});

test("rules: one draft at a time, nothing to roll back or export, reset clears", async () => {
  const client = createMockTransformClient();
  await client.fix(TARGET);
  try {
    await client.fix(TARGET);
    throw new Error("Expected a rejection");
  } catch (error) {
    expect((error as TransformServiceError).code).toBe("draft_pending");
  }
  try {
    await client.exportTransforms(ID, "sql");
    throw new Error("Expected a rejection");
  } catch (error) {
    expect((error as TransformServiceError).code).toBe("nothing_to_export");
  }
  await client.reset(ID);
  expect(await client.getChanges(ID)).toEqual({ draft: null, applied: [] });
});

test("the fixed rows are trimmed and title-cased", async () => {
  const client = createMockTransformClient();
  await client.fix(TARGET);
  expect(client.virtualTablesFor(ID)[0]?.rows[0]).toMatchObject({ title: "Toy Story (1995)", genres: "Adventure|Animation|Children" });
});

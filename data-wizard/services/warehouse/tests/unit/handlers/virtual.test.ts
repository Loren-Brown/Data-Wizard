/** Tests for the virtual view of the warehouse: `view` on description and data, and the check endpoint (transform service plan). */
import { describe, expect, test } from "bun:test";
import { HttpError } from "../../../src/http.ts";
import type { DataSample, WarehouseDescription } from "../../../src/types.ts";
import { DEMO_CONNECTION, UNKNOWN_ID, UNSUPPORTED_CONNECTION, VIRTUAL_MESSY, VIRTUAL_ROWS } from "../../helpers/fakes.ts";
import { createTestApp, errorCode, errorField } from "../../helpers/http-helpers.ts";

const DESCRIBE = `/warehouse/description/${DEMO_CONNECTION.id}`;
const SAMPLE = { warehouseConnectionId: DEMO_CONNECTION.id, schema: "movie", sampleLimit: 5 };

describe("GET /warehouse/description?view=", () => {
  test("view=virtual swaps in the virtual tables from the transform service", async () => {
    const { call, transforms } = createTestApp();
    transforms.tables.set(DEMO_CONNECTION.id, [VIRTUAL_MESSY]);
    const result = await call("GET", `${DESCRIBE}?view=virtual`);
    expect(result.status).toBe(200);
    const tables = (result.body as WarehouseDescription).schemas[0]?.tables ?? [];
    expect(tables.map((t) => [t.name, t.origin, t.virtualOf])).toEqual([["movies_virtual", "virtual", "movies"]]);
    expect(transforms.calls).toEqual([DEMO_CONNECTION.id]);
  });

  test("view=original (and no view) never calls the transform service and adds no origin", async () => {
    const { call, transforms } = createTestApp();
    for (const path of [DESCRIBE, `${DESCRIBE}?view=original`]) {
      const table = ((await call("GET", path)).body as WarehouseDescription).schemas[0]?.tables[0];
      expect(table?.name).toBe("movies");
      expect(table?.origin).toBeUndefined();
    }
    expect(transforms.calls).toEqual([]);
  });

  test("an unknown view is 400 naming the field", async () => {
    const result = await createTestApp().call("GET", `${DESCRIBE}?view=both`);
    expect(result.status).toBe(400);
    expect(errorField(result.body)).toBe("view");
  });

  test("view=virtual with the transform service down is 502; original still works", async () => {
    const { call, transforms } = createTestApp();
    transforms.failure = new HttpError(502, "transform_service_unavailable", "Transform service unavailable: no response");
    const virtual = await call("GET", `${DESCRIBE}?view=virtual`);
    expect(virtual.status).toBe(502);
    expect(errorCode(virtual.body)).toBe("transform_service_unavailable");
    expect((await call("GET", DESCRIBE)).status).toBe(200);
  });
});

describe("POST /warehouse/data with view", () => {
  test("a virtual table runs its compiled SQL with the limit; columns come from the virtual table", async () => {
    const { call, warehouses, transforms } = createTestApp();
    transforms.tables.set(DEMO_CONNECTION.id, [VIRTUAL_MESSY]);
    const result = await call("POST", "/warehouse/data", { ...SAMPLE, table: "movies_virtual", view: "virtual" });
    expect(result.status).toBe(200);
    expect(result.body as DataSample).toEqual({
      ...SAMPLE,
      table: "movies_virtual",
      view: "virtual",
      columns: ["movie_id", "title"],
      rows: VIRTUAL_ROWS,
    });
    expect(warehouses.calls).toEqual([
      { method: "query", address: DEMO_CONNECTION.address, sql: VIRTUAL_MESSY.compiledSql, limit: 5 },
    ]);
  });

  test("in virtual view, a replaced table's original name is 404", async () => {
    const { call, transforms } = createTestApp();
    transforms.tables.set(DEMO_CONNECTION.id, [VIRTUAL_MESSY]);
    const result = await call("POST", "/warehouse/data", { ...SAMPLE, table: "movies", view: "virtual" });
    expect(result.status).toBe(404);
  });

  test("in virtual view, an untouched table reads the original", async () => {
    const { call, warehouses } = createTestApp();
    const result = await call("POST", "/warehouse/data", { ...SAMPLE, table: "movies", view: "virtual" });
    expect(result.status).toBe(200);
    expect(warehouses.calls[0]?.method).toBe("sample");
  });

  test("a _virtual name in the original view is 404 without calling the transform service", async () => {
    const { call, transforms } = createTestApp();
    const result = await call("POST", "/warehouse/data", { ...SAMPLE, table: "movies_virtual" });
    expect(result.status).toBe(404);
    expect(transforms.calls).toEqual([]);
  });

  test("an unknown view is 400 naming the field", async () => {
    const result = await createTestApp().call("POST", "/warehouse/data", { ...SAMPLE, table: "movies", view: "draft" });
    expect(result.status).toBe(400);
    expect(errorField(result.body)).toBe("view");
  });
});

describe("POST /warehouse/virtual/check", () => {
  const VALID = { warehouseConnectionId: DEMO_CONNECTION.id, queries: [{ name: "movies_virtual", sql: "SELECT 1 AS a" }] };

  test("runs the queries through the gateway (trialRows defaults to 100) and returns the results", async () => {
    const { call, warehouses } = createTestApp();
    warehouses.checkResults = [{ name: "movies_virtual", ok: false, error: "column t.nope does not exist" }];
    const result = await call("POST", "/warehouse/virtual/check", VALID);
    expect(result.status).toBe(200);
    expect(result.body).toEqual({ results: [{ name: "movies_virtual", ok: false, error: "column t.nope does not exist" }] });
    expect(warehouses.calls).toEqual([
      { method: "check", address: DEMO_CONNECTION.address, queries: VALID.queries, limit: 100 },
    ]);
  });

  test.each([
    ["no queries", { ...VALID, queries: [] }, "queries"],
    ["21 queries", { ...VALID, queries: Array.from({ length: 21 }, (_, i) => ({ name: `q${String(i)}`, sql: "SELECT 1" })) }, "queries"],
    ["a query without sql", { ...VALID, queries: [{ name: "a" }] }, "queries"],
    ["an empty sql", { ...VALID, queries: [{ name: "a", sql: " " }] }, "queries"],
    ["a query over 50,000 characters", { ...VALID, queries: [{ name: "a", sql: "x".repeat(50_001) }] }, "queries"],
    ["a duplicate name", { ...VALID, queries: [{ name: "a", sql: "SELECT 1" }, { name: "a", sql: "SELECT 2" }] }, "queries"],
    ["trialRows 0", { ...VALID, trialRows: 0 }, "trialRows"],
    ["an unknown field", { ...VALID, extra: true }, "extra"],
    ["a bad connection id", { ...VALID, warehouseConnectionId: "x" }, "warehouseConnectionId"],
  ])("%s is 400 naming the field", async (_label, body, field) => {
    const { call, warehouses } = createTestApp();
    const result = await call("POST", "/warehouse/virtual/check", body);
    expect(result.status).toBe(400);
    expect(errorField(result.body)).toBe(field);
    expect(warehouses.calls).toEqual([]);
  });

  test("an unknown connection is 404; a non-Postgres one is 422", async () => {
    const { call } = createTestApp();
    expect((await call("POST", "/warehouse/virtual/check", { ...VALID, warehouseConnectionId: UNKNOWN_ID })).status).toBe(404);
    expect((await call("POST", "/warehouse/virtual/check", { ...VALID, warehouseConnectionId: UNSUPPORTED_CONNECTION.id })).status).toBe(
      422,
    );
  });
});

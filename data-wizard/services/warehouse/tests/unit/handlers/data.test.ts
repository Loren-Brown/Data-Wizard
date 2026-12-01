/** Tests for POST /warehouse/data (plan cases 9–11). */
import { describe, expect, test } from "bun:test";
import { HttpError } from "../../../src/http.ts";
import { DEMO_CONNECTION, FIXTURE_ROWS, UNKNOWN_ID, UNSUPPORTED_CONNECTION } from "../../helpers/fakes.ts";
import { createTestApp, errorCode, errorField } from "../../helpers/http-helpers.ts";

/** A valid request body for `movie.movies`. */
const VALID = { warehouseConnectionId: DEMO_CONNECTION.id, schema: "movie", table: "movies", sampleLimit: 1 };

describe("POST /warehouse/data", () => {
  test("9. passes schema, table, and limit to the gateway and returns columns and rows", async () => {
    const { call, warehouses } = createTestApp();
    const result = await call("POST", "/warehouse/data", VALID);
    expect(result.status).toBe(200);
    expect(result.body).toEqual({
      warehouseConnectionId: DEMO_CONNECTION.id,
      schema: "movie",
      table: "movies",
      sampleLimit: 1,
      view: "original",
      columns: FIXTURE_ROWS.columns,
      rows: FIXTURE_ROWS.rows.slice(0, 1),
    });
    expect(warehouses.calls).toEqual([
      { method: "sample", address: DEMO_CONNECTION.address, ref: { schema: "movie", table: "movies" }, limit: 1 },
    ]);
  });

  test("9. sampleLimit defaults to 25", async () => {
    const { call, warehouses } = createTestApp();
    const result = await call("POST", "/warehouse/data", { ...VALID, sampleLimit: undefined });
    expect(result.status).toBe(200);
    expect((result.body as { sampleLimit: number }).sampleLimit).toBe(25);
    expect(warehouses.calls[0]?.limit).toBe(25);
  });

  test.each([1, 1000])("9. accepts the bound sampleLimit %d", async (sampleLimit) => {
    const { call } = createTestApp();
    expect((await call("POST", "/warehouse/data", { ...VALID, sampleLimit })).status).toBe(200);
  });

  test.each([
    ["warehouseConnectionId", { ...VALID, warehouseConnectionId: undefined }],
    ["warehouseConnectionId", { ...VALID, warehouseConnectionId: "abc" }],
    ["schema", { ...VALID, schema: undefined }],
    ["schema", { ...VALID, schema: "  " }],
    ["table", { ...VALID, table: "" }],
    ["table", { ...VALID, table: 7 }],
    ["sampleLimit", { ...VALID, sampleLimit: 0 }],
    ["sampleLimit", { ...VALID, sampleLimit: 1001 }],
    ["sampleLimit", { ...VALID, sampleLimit: 2.5 }],
    ["sampleLimit", { ...VALID, sampleLimit: "10" }],
    ["extra", { ...VALID, extra: true }],
  ])("10. an invalid %s returns 400 naming the field (%j)", async (field, body) => {
    const { call, warehouses } = createTestApp();
    const result = await call("POST", "/warehouse/data", body);
    expect(result.status).toBe(400);
    expect(errorCode(result.body)).toBe("validation_failed");
    expect(errorField(result.body)).toBe(field);
    expect(warehouses.calls).toEqual([]);
  });

  // Each case is wrapped in an array so test.each doesn't spread `[]` into zero arguments.
  test.each([[null], [[]], ["text"], [3]])("10. a body that is not an object (%j) returns 400", async (body) => {
    const { call } = createTestApp();
    const result = await call("POST", "/warehouse/data", JSON.stringify(body));
    expect(result.status).toBe(400);
    expect(errorCode(result.body)).toBe("validation_failed");
  });

  test("11. an unknown table returns 404", async () => {
    const { call } = createTestApp();
    const result = await call("POST", "/warehouse/data", { ...VALID, table: "nope" });
    expect(result.status).toBe(404);
    expect(errorCode(result.body)).toBe("not_found");
  });

  test("11. an unknown connection returns 404", async () => {
    const { call } = createTestApp();
    const result = await call("POST", "/warehouse/data", { ...VALID, warehouseConnectionId: UNKNOWN_ID });
    expect(result.status).toBe(404);
  });

  test("11. a non-Postgres address returns 422", async () => {
    const { call, warehouses } = createTestApp();
    const result = await call("POST", "/warehouse/data", { ...VALID, warehouseConnectionId: UNSUPPORTED_CONNECTION.id });
    expect(result.status).toBe(422);
    expect(errorCode(result.body)).toBe("warehouse_not_supported");
    expect(warehouses.calls).toEqual([]);
  });

  test("an unreachable warehouse returns 502", async () => {
    const { call, warehouses } = createTestApp();
    warehouses.failure = new HttpError(502, "warehouse_unavailable", "Warehouse unavailable: connection timed out");
    const result = await call("POST", "/warehouse/data", VALID);
    expect(result.status).toBe(502);
    expect(errorCode(result.body)).toBe("warehouse_unavailable");
  });
});

/** Tests for GET /warehouse/description/{warehouseConnectionId} (plan cases 7–8). */
import { describe, expect, test } from "bun:test";
import { HttpError } from "../../../src/http.ts";
import { DEMO_CONNECTION, FIXTURE_SCHEMAS, UNKNOWN_ID, UNSUPPORTED_CONNECTION } from "../../helpers/fakes.ts";
import { createTestApp, errorCode } from "../../helpers/http-helpers.ts";

const path = (id: string): string => `/warehouse/description/${id}`;

describe("GET /warehouse/description/{warehouseConnectionId}", () => {
  test("7. returns the gateway's schemas with the connection's name and environment", async () => {
    const { call, warehouses } = createTestApp();
    const result = await call("GET", path(DEMO_CONNECTION.id));
    expect(result.status).toBe(200);
    expect(result.body).toEqual({
      warehouseConnectionId: DEMO_CONNECTION.id,
      name: "Demo Warehouse",
      environment: "demo",
      schemas: FIXTURE_SCHEMAS,
    });
    expect(warehouses.calls).toEqual([{ method: "describe", address: DEMO_CONNECTION.address }]);
  });

  test("7. returns 404 for an unknown connection", async () => {
    const { call, warehouses } = createTestApp();
    const result = await call("GET", path(UNKNOWN_ID));
    expect(result.status).toBe(404);
    expect(errorCode(result.body)).toBe("not_found");
    expect(warehouses.calls).toEqual([]);
  });

  test("8. returns 422 warehouse_not_supported for a non-Postgres address, without connecting", async () => {
    const { call, warehouses } = createTestApp();
    const result = await call("GET", path(UNSUPPORTED_CONNECTION.id));
    expect(result.status).toBe(422);
    expect(errorCode(result.body)).toBe("warehouse_not_supported");
    expect(JSON.stringify(result.body)).not.toContain("snowflake://");
    expect(warehouses.calls).toEqual([]);
  });

  test("8. passes a warehouse_unavailable error through, without the address", async () => {
    const { call, warehouses } = createTestApp();
    warehouses.failure = new HttpError(502, "warehouse_unavailable", "Warehouse unavailable: connection refused");
    const result = await call("GET", path(DEMO_CONNECTION.id));
    expect(result.status).toBe(502);
    expect(errorCode(result.body)).toBe("warehouse_unavailable");
    expect(JSON.stringify(result.body)).not.toContain("secret");
  });

  test("returns 502 when the users service is down", async () => {
    const { call, users } = createTestApp();
    users.up = false;
    const result = await call("GET", path(DEMO_CONNECTION.id));
    expect(result.status).toBe(502);
    expect(errorCode(result.body)).toBe("users_service_unavailable");
  });
});

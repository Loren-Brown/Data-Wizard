/** Tests for GET /warehouse/{userId} (plan case 6). */
import { describe, expect, test } from "bun:test";
import { DEMO_CONNECTION, EMPTY_USER_ID, LOREN_ID, UNKNOWN_ID, UNSUPPORTED_CONNECTION } from "../../helpers/fakes.ts";
import { createTestApp, errorCode } from "../../helpers/http-helpers.ts";

describe("GET /warehouse/{userId}", () => {
  test("6. lists the user's warehouses with id, name, and environment", async () => {
    const { call } = createTestApp();
    const result = await call("GET", `/warehouse/${LOREN_ID}`);
    expect(result.status).toBe(200);
    expect(result.body).toEqual({
      warehouses: [
        { warehouseConnectionId: DEMO_CONNECTION.id, name: "Demo Warehouse", environment: "demo" },
        { warehouseConnectionId: UNSUPPORTED_CONNECTION.id, name: "Snowflake", environment: "production" },
      ],
    });
  });

  test("6. never returns the address", async () => {
    const { call } = createTestApp();
    const text = JSON.stringify((await call("GET", `/warehouse/${LOREN_ID}`)).body);
    expect(text).not.toContain("address");
    expect(text).not.toContain("secret");
  });

  test("6. accepts an upper-case UUID", async () => {
    const { call } = createTestApp();
    expect((await call("GET", `/warehouse/${LOREN_ID.toUpperCase()}`)).status).toBe(200);
  });

  test("6. returns an empty list for a user with no connections", async () => {
    const { call } = createTestApp();
    const result = await call("GET", `/warehouse/${EMPTY_USER_ID}`);
    expect(result.status).toBe(200);
    expect(result.body).toEqual({ warehouses: [] });
  });

  test("6. returns 404 for an unknown user", async () => {
    const { call } = createTestApp();
    const result = await call("GET", `/warehouse/${UNKNOWN_ID}`);
    expect(result.status).toBe(404);
    expect(errorCode(result.body)).toBe("not_found");
  });

  test("6. returns 502 when the users service is down", async () => {
    const { call, users } = createTestApp();
    users.up = false;
    const result = await call("GET", `/warehouse/${LOREN_ID}`);
    expect(result.status).toBe(502);
    expect(errorCode(result.body)).toBe("users_service_unavailable");
  });
});

/** Tests for GET /warehouse/health (plan case 5). */
import { describe, expect, test } from "bun:test";
import { createTestApp } from "../../helpers/http-helpers.ts";

describe("GET /warehouse/health", () => {
  test("5. returns 200 when the users service answers", async () => {
    const { call } = createTestApp();
    const result = await call("GET", "/warehouse/health");
    expect(result.status).toBe(200);
    expect(result.body).toEqual({ status: "ok", usersService: "ok" });
  });

  test("5. returns 503 with usersService unreachable when it does not", async () => {
    const { call, users } = createTestApp();
    users.up = false;
    const result = await call("GET", "/warehouse/health");
    expect(result.status).toBe(503);
    expect(result.body).toEqual({ status: "unavailable", usersService: "unreachable" });
  });

  test("5. does not touch any warehouse", async () => {
    const { call, warehouses } = createTestApp();
    await call("GET", "/warehouse/health");
    expect(warehouses.calls).toEqual([]);
  });
});

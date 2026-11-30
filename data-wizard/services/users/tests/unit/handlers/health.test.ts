/** Tests for GET /users/health (plan case 7). */
import { describe, expect, test } from "bun:test";
import { createTestApp } from "../../helpers/http-helpers.ts";

describe("GET /users/health", () => {
  test("7. returns 200 ok when the database is up", async () => {
    const { call } = createTestApp();
    const result = await call("GET", "/users/health");
    expect(result.status).toBe(200);
    expect(result.body).toEqual({ status: "ok", database: "ok" });
  });

  test("7. returns 503 unavailable when the database is down", async () => {
    const { call, repository } = createTestApp();
    repository.databaseDown = true;
    const result = await call("GET", "/users/health");
    expect(result.status).toBe(503);
    expect(result.body).toEqual({ status: "unavailable", database: "unreachable" });
  });
});

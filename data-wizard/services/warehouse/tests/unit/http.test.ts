/** Tests for routing, CORS, and error handling (plan cases 2–4). */
import { describe, expect, test } from "bun:test";
import { createTestApp, errorCode, TEST_ORIGIN } from "../../test/http-helpers.ts";

describe("HTTP basics", () => {
  test("2. responses are JSON with CORS headers for the configured origin", async () => {
    const { call } = createTestApp();
    const result = await call("GET", "/warehouse/health");
    expect(result.headers.get("Content-Type")).toContain("application/json");
    expect(result.headers.get("Access-Control-Allow-Origin")).toBe(TEST_ORIGIN);
  });

  test("2. error responses also carry CORS headers", async () => {
    const { call } = createTestApp();
    const result = await call("GET", "/nope");
    expect(result.headers.get("Access-Control-Allow-Origin")).toBe(TEST_ORIGIN);
  });

  test.each(["/warehouse/health", "/warehouse/data", "/warehouse/description/00000000-0000-4000-8000-0000000000c1"])(
    "2. OPTIONS %s returns 204 with allowed methods and headers",
    async (path) => {
      const { call } = createTestApp();
      const result = await call("OPTIONS", path);
      expect(result.status).toBe(204);
      expect(result.body).toBeNull();
      expect(result.headers.get("Access-Control-Allow-Methods")).toContain("POST");
      expect(result.headers.get("Access-Control-Allow-Headers")).toContain("Content-Type");
    },
  );

  test("2. an unknown path returns 404 not_found", async () => {
    const { call } = createTestApp();
    const result = await call("GET", "/warehouse/nothing/here/at-all");
    expect(result.status).toBe(404);
    expect(errorCode(result.body)).toBe("not_found");
  });

  test("2. a wrong method on a known path returns 405 with an Allow header", async () => {
    const { call } = createTestApp();
    const result = await call("DELETE", "/warehouse/description/00000000-0000-4000-8000-0000000000c1");
    expect(result.status).toBe(405);
    expect(errorCode(result.body)).toBe("method_not_allowed");
    expect(result.headers.get("Allow")).toBe("GET");
  });

  test("3. GET /warehouse/data is a 405 (POST only), not a user id", async () => {
    const { call } = createTestApp();
    const result = await call("GET", "/warehouse/data");
    expect(result.status).toBe(405);
    expect(result.headers.get("Allow")).toBe("POST");
  });

  test("3. POST /warehouse/health is a 405, not a user id", async () => {
    const { call } = createTestApp();
    const result = await call("POST", "/warehouse/health", {});
    expect(result.status).toBe(405);
    expect(result.headers.get("Allow")).toBe("GET");
  });

  test("3. GET /warehouse/health reaches the health handler", async () => {
    const { call } = createTestApp();
    expect((await call("GET", "/warehouse/health")).body).toEqual({ status: "ok", usersService: "ok" });
  });

  test.each(["/warehouse/not-a-uuid", "/warehouse/description/123"])(
    "4. GET %s with a malformed UUID returns 400 invalid_id",
    async (path) => {
      const { call } = createTestApp();
      const result = await call("GET", path);
      expect(result.status).toBe(400);
      expect(errorCode(result.body)).toBe("invalid_id");
    },
  );

  test("4. a non-JSON body returns 400 invalid_json", async () => {
    const { call } = createTestApp();
    const result = await call("POST", "/warehouse/data", "{not json");
    expect(result.status).toBe(400);
    expect(errorCode(result.body)).toBe("invalid_json");
  });

  test("an unexpected error returns 500 without leaking details, and is logged", async () => {
    const { call, warehouses, logged } = createTestApp();
    warehouses.failure = new Error('relation "secret_table" does not exist');
    const result = await call("GET", "/warehouse/description/00000000-0000-4000-8000-0000000000c1");
    expect(result.status).toBe(500);
    expect(errorCode(result.body)).toBe("internal_error");
    expect(JSON.stringify(result.body)).not.toContain("secret_table");
    expect(logged).toHaveLength(1);
  });
});

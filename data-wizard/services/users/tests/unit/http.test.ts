/** Tests for routing, CORS, and error handling (plan cases 2–6). */
import { describe, expect, test } from "bun:test";
import { createTestApp, errorCode, TEST_ORIGIN } from "../../test/http-helpers.ts";

describe("HTTP basics", () => {
  test("2. responses are JSON with CORS headers for the configured origin", async () => {
    const { call } = createTestApp();
    const result = await call("GET", "/users/health");
    expect(result.headers.get("Content-Type")).toContain("application/json");
    expect(result.headers.get("Access-Control-Allow-Origin")).toBe(TEST_ORIGIN);
  });

  test("2. error responses also carry CORS headers", async () => {
    const { call } = createTestApp();
    const result = await call("GET", "/nope");
    expect(result.headers.get("Access-Control-Allow-Origin")).toBe(TEST_ORIGIN);
  });

  test.each(["/users/health", "/users/connection", "/users/connection/00000000-0000-4000-8000-0000000000c1"])(
    "3. OPTIONS %s returns 204 with allowed methods and headers",
    async (path) => {
      const { call } = createTestApp();
      const result = await call("OPTIONS", path);
      expect(result.status).toBe(204);
      expect(result.body).toBeNull();
      expect(result.headers.get("Access-Control-Allow-Methods")).toContain("PUT");
      expect(result.headers.get("Access-Control-Allow-Headers")).toContain("Content-Type");
    },
  );

  test("4. an unknown path returns 404 not_found", async () => {
    const { call } = createTestApp();
    const result = await call("GET", "/users/nothing/here");
    expect(result.status).toBe(404);
    expect(errorCode(result.body)).toBe("not_found");
  });

  test("4. a wrong method on a known path returns 405 with an Allow header", async () => {
    const { call } = createTestApp();
    const result = await call("DELETE", "/users/health");
    expect(result.status).toBe(405);
    expect(errorCode(result.body)).toBe("method_not_allowed");
    expect(result.headers.get("Allow")).toBe("GET");
  });

  test.each([
    ["GET", "/users/app-preferences/not-a-uuid"],
    ["POST", "/users/app-preferences/123"],
    ["GET", "/users/connections/u-analyst"],
    ["GET", "/users/connection/xyz"],
    ["PUT", "/users/connection/xyz"],
    ["DELETE", "/users/connection/xyz"],
  ])("5. %s %s with a malformed UUID returns 400 invalid_id", async (method, path) => {
    const { call } = createTestApp();
    const result = await call(method, path, method === "GET" || method === "DELETE" ? undefined : {});
    expect(result.status).toBe(400);
    expect(errorCode(result.body)).toBe("invalid_id");
  });

  test.each([
    ["POST", "/users/app-preferences/00000000-0000-4000-8000-000000000001"],
    ["POST", "/users/connection"],
    ["PUT", "/users/connection/00000000-0000-4000-8000-0000000000c1"],
  ])("6. %s %s with a non-JSON body returns 400 invalid_json", async (method, path) => {
    const { call } = createTestApp();
    const result = await call(method, path, "{not json");
    expect(result.status).toBe(400);
    expect(errorCode(result.body)).toBe("invalid_json");
  });

  test("an unexpected repository error returns 500 without leaking details", async () => {
    const { call, repository } = createTestApp();
    repository.findUserByEmail = () => Promise.reject(new Error("relation users does not exist"));
    const result = await call("GET", "/users/user/loren.brown%40data-wizard.demo");
    expect(result.status).toBe(500);
    expect(errorCode(result.body)).toBe("internal_error");
    expect(JSON.stringify(result.body)).not.toContain("relation");
  });
});

/** Tests for the connection endpoints (plan cases 13–16). */
import { describe, expect, test } from "bun:test";
import { createTestApp, errorCode } from "../../helpers/http-helpers.ts";
import { DEMO_CONNECTION, LOREN, SAM } from "../../helpers/in-memory-repository.ts";

const UNKNOWN = "00000000-0000-4000-8000-0000000000ff";
const VALID_FIELDS = { name: "Prod", environment: "production", address: "postgresql://prod/db" };

describe("GET /users/connections/{userId}", () => {
  test("13. lists the user's connections", async () => {
    const { call } = createTestApp();
    const result = await call("GET", `/users/connections/${LOREN.userId}`);
    expect(result.status).toBe(200);
    expect(result.body).toEqual({ connections: [DEMO_CONNECTION] });
  });

  test("13. a user with none gets an empty list", async () => {
    const { call } = createTestApp();
    const result = await call("GET", `/users/connections/${SAM.userId}`);
    expect(result.body).toEqual({ connections: [] });
  });

  test("13. an unknown user returns 404", async () => {
    const { call } = createTestApp();
    expect((await call("GET", `/users/connections/${UNKNOWN}`)).status).toBe(404);
  });
});

describe("POST /users/connection", () => {
  test("14. creates a connection and returns 201 with its id", async () => {
    const { call } = createTestApp();
    const result = await call("POST", "/users/connection", { userId: SAM.userId, ...VALID_FIELDS });
    expect(result.status).toBe(201);
    const created = result.body as Record<string, unknown>;
    expect(created).toEqual({ id: expect.any(String) as unknown, userId: SAM.userId, ...VALID_FIELDS });
    const listed = await call("GET", `/users/connections/${SAM.userId}`);
    expect(listed.body).toEqual({ connections: [created] });
  });

  test("14. an unknown userId returns 404", async () => {
    const { call } = createTestApp();
    const result = await call("POST", "/users/connection", { userId: UNKNOWN, ...VALID_FIELDS });
    expect(result.status).toBe(404);
  });

  test("14. a malformed userId in the body returns 400 naming the field", async () => {
    const { call } = createTestApp();
    const result = await call("POST", "/users/connection", { userId: "u-1", ...VALID_FIELDS });
    expect(result.status).toBe(400);
    expect((result.body as { error: { field: string } }).error.field).toBe("userId");
  });
});

describe("connection body validation", () => {
  test.each([
    ["missing name", { environment: "demo", address: "a" }, "name"],
    ["empty name", { name: "  ", environment: "demo", address: "a" }, "name"],
    ["missing address", { name: "n", environment: "demo" }, "address"],
    ["bad environment", { name: "n", environment: "staging", address: "a" }, "environment"],
    ["non-string name", { name: 5, environment: "demo", address: "a" }, "name"],
    ["unknown field", { name: "n", environment: "demo", address: "a", port: 1 }, "port"],
  ])("15. %s returns 400 naming the field (POST and PUT)", async (_label, fields, field) => {
    const { call } = createTestApp();
    for (const [method, path, body] of [
      ["POST", "/users/connection", { userId: LOREN.userId, ...fields }],
      ["PUT", `/users/connection/${DEMO_CONNECTION.id}`, fields],
    ] as const) {
      const result = await call(method, path, body);
      expect(result.status).toBe(400);
      expect(errorCode(result.body)).toBe("validation_failed");
      expect((result.body as { error: { field: string } }).error.field).toBe(field);
    }
  });
});

describe("/users/connection/{connectionId}", () => {
  test("16. GET returns the connection", async () => {
    const { call } = createTestApp();
    const result = await call("GET", `/users/connection/${DEMO_CONNECTION.id}`);
    expect(result.status).toBe(200);
    expect(result.body).toEqual(DEMO_CONNECTION);
  });

  test("16. PUT replaces the fields and returns 200", async () => {
    const { call } = createTestApp();
    const result = await call("PUT", `/users/connection/${DEMO_CONNECTION.id}`, VALID_FIELDS);
    expect(result.status).toBe(200);
    expect(result.body).toEqual({ id: DEMO_CONNECTION.id, userId: LOREN.userId, ...VALID_FIELDS });
  });

  test("16. DELETE returns 204 and the connection is gone", async () => {
    const { call } = createTestApp();
    const result = await call("DELETE", `/users/connection/${DEMO_CONNECTION.id}`);
    expect(result.status).toBe(204);
    expect(result.body).toBeNull();
    expect((await call("GET", `/users/connection/${DEMO_CONNECTION.id}`)).status).toBe(404);
  });

  test.each([
    ["GET", undefined],
    ["PUT", VALID_FIELDS],
    ["DELETE", undefined],
  ])("16. %s on an unknown id returns 404", async (method, body) => {
    const { call } = createTestApp();
    const result = await call(method, `/users/connection/${UNKNOWN}`, body);
    expect(result.status).toBe(404);
    expect(errorCode(result.body)).toBe("not_found");
  });
});

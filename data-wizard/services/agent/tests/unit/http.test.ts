/** Tests for HTTP helpers and request validation (agent plan cases 2 and 18). */
import { describe, expect, test } from "bun:test";
import { corsHeaders, errorBody, HttpError, readJson, respond } from "../../src/http.ts";
import { parseSessionCreate, requireUuidParam } from "../../src/validation.ts";

describe("http helpers", () => {
  test("CORS allows the configured origin, GET, POST, DELETE, and OPTIONS", () => {
    const headers = corsHeaders("http://localhost:3000");
    expect(headers["Access-Control-Allow-Origin"]).toBe("http://localhost:3000");
    expect(headers["Access-Control-Allow-Methods"]).toBe("GET, POST, DELETE, OPTIONS");
  });

  test("204 responses have no body; others are JSON", async () => {
    expect(await respond(204, { ignored: true }, {}).text()).toBe("");
    const response = respond(200, { ok: true }, {});
    expect(response.headers.get("Content-Type")).toContain("application/json");
    expect(await response.json()).toEqual({ ok: true });
  });

  test("errorBody includes the field only when set", () => {
    expect(errorBody(new HttpError(404, "not_found", "Session not found"))).toEqual({
      error: { code: "not_found", message: "Session not found" },
    });
    expect(errorBody(new HttpError(400, "validation_failed", "bad", "x")).error.field).toBe("x");
  });

  test("readJson rejects a body that is not JSON", async () => {
    let caught: unknown;
    try {
      await readJson(new Request("http://x", { method: "POST", body: "{nope" }));
    } catch (error) {
      caught = error;
    }
    expect((caught as HttpError).code).toBe("invalid_json");
  });
});

describe("validation", () => {
  test("requireUuidParam lower-cases a UUID and rejects anything else", () => {
    expect(requireUuidParam("AAAAAAAA-0000-4000-8000-000000000001", "sessionId")).toBe(
      "aaaaaaaa-0000-4000-8000-000000000001",
    );
    expect(() => requireUuidParam("nope", "sessionId")).toThrow("sessionId must be a UUID");
  });

  test.each([
    ["a non-object", "x", undefined],
    ["null", null, undefined],
    ["a missing id", {}, "warehouseConnectionId"],
    ["a non-UUID id", { warehouseConnectionId: "abc" }, "warehouseConnectionId"],
    ["an unknown field", { warehouseConnectionId: "00000000-0000-4000-8000-000000000001", apiKey: "sk" }, "apiKey"],
  ])("18. parseSessionCreate rejects %s", (_label, body, field) => {
    let caught: unknown;
    try {
      parseSessionCreate(body);
    } catch (error) {
      caught = error;
    }
    expect((caught as HttpError).code).toBe("validation_failed");
    expect((caught as HttpError).field).toBe(field);
  });
});

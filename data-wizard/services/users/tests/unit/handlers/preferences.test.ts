/** Tests for /users/app-preferences/{userId} (plan cases 9–12). */
import { describe, expect, test } from "bun:test";
import { createTestApp, errorCode } from "../../helpers/http-helpers.ts";
import { LOREN, SAM } from "../../helpers/in-memory-repository.ts";

const UNKNOWN = "00000000-0000-4000-8000-0000000000ff";
const path = (userId: string): string => `/users/app-preferences/${userId}`;

describe("GET /users/app-preferences/{userId}", () => {
  test("9. returns the stored preferences", async () => {
    const { call } = createTestApp();
    const result = await call("GET", path(LOREN.userId));
    expect(result.status).toBe(200);
    expect(result.body).toEqual({ userId: LOREN.userId, darkMode: true, devMode: false });
  });

  test("9. a user without a stored row gets the defaults", async () => {
    const { call } = createTestApp();
    const result = await call("GET", path(SAM.userId));
    expect(result.body).toEqual({ userId: SAM.userId, darkMode: false, devMode: false });
  });

  test("9. an unknown user returns 404", async () => {
    const { call } = createTestApp();
    const result = await call("GET", path(UNKNOWN));
    expect(result.status).toBe(404);
  });
});

describe("POST /users/app-preferences/{userId}", () => {
  test("10. a partial update changes only that field and returns the full preferences", async () => {
    const { call } = createTestApp();
    const result = await call("POST", path(LOREN.userId), { devMode: true });
    expect(result.status).toBe(200);
    expect(result.body).toEqual({ userId: LOREN.userId, darkMode: true, devMode: true });
    const reread = await call("GET", path(LOREN.userId));
    expect(reread.body).toEqual({ userId: LOREN.userId, darkMode: true, devMode: true });
  });

  test.each([
    ["an empty object", {}, undefined],
    ["an unknown field", { darkMode: true, theme: "blue" }, "theme"],
    ["a non-boolean value", { darkMode: "yes" }, "darkMode"],
    ["an array", [true], undefined],
    ["null", null, undefined],
  ])("11. %s returns 400 validation_failed", async (_label, body, field) => {
    const { call } = createTestApp();
    const result = await call("POST", path(LOREN.userId), body);
    expect(result.status).toBe(400);
    expect(errorCode(result.body)).toBe("validation_failed");
    if (field) expect((result.body as { error: { field?: string } }).error.field).toBe(field);
  });

  test("12. a user without a preferences row gets one created", async () => {
    const { call, repository } = createTestApp();
    const result = await call("POST", path(SAM.userId), { darkMode: true });
    expect(result.body).toEqual({ userId: SAM.userId, darkMode: true, devMode: false });
    expect(await repository.getPreferences(SAM.userId)).toEqual({
      userId: SAM.userId,
      darkMode: true,
      devMode: false,
    });
  });

  test("an unknown user returns 404", async () => {
    const { call } = createTestApp();
    const result = await call("POST", path(UNKNOWN), { darkMode: true });
    expect(result.status).toBe(404);
  });
});

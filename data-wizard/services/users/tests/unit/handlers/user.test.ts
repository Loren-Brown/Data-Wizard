/** Tests for GET /users/user/{email} (plan case 8). */
import { describe, expect, test } from "bun:test";
import { createTestApp, errorCode } from "../../helpers/http-helpers.ts";
import { LOREN, SAM } from "../../helpers/in-memory-repository.ts";

describe("GET /users/user/{email}", () => {
  test("8. returns the user, including userId", async () => {
    const { call } = createTestApp();
    const result = await call("GET", `/users/user/${encodeURIComponent(LOREN.email)}`);
    expect(result.status).toBe(200);
    expect(result.body).toEqual({
      userId: "00000000-0000-4000-8000-000000000001",
      firstName: "Loren",
      lastName: "Brown",
      email: "loren.brown@data-wizard.demo",
    });
  });

  test("8. matching ignores case and surrounding whitespace", async () => {
    const { call } = createTestApp();
    const result = await call("GET", `/users/user/${encodeURIComponent("  LOREN.Brown@Data-Wizard.demo ")}`);
    expect(result.status).toBe(200);
    expect((result.body as { userId: string }).userId).toBe(LOREN.userId);
  });

  test("8. URL-encoded characters such as + are decoded", async () => {
    const { call } = createTestApp();
    const result = await call("GET", `/users/user/${encodeURIComponent(SAM.email)}`);
    expect(result.status).toBe(200);
    expect((result.body as { userId: string }).userId).toBe(SAM.userId);
  });

  test("8. an unknown email returns 404", async () => {
    const { call } = createTestApp();
    const result = await call("GET", "/users/user/nobody%40data-wizard.demo");
    expect(result.status).toBe(404);
    expect(errorCode(result.body)).toBe("not_found");
  });

  test.each(["not-an-email", "%20", "a%40b"])("8. %s returns 400 invalid_email", async (value) => {
    const { call } = createTestApp();
    const result = await call("GET", `/users/user/${value}`);
    expect(result.status).toBe(400);
    expect(errorCode(result.body)).toBe("invalid_email");
  });
});

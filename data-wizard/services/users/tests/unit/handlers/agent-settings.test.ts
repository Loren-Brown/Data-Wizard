/** Tests for /users/agent-settings/{userId} (agent plan cases 4–9). */
import { describe, expect, test } from "bun:test";
import { createTestApp, errorCode, TEST_ENCRYPTION_KEY } from "../../helpers/http-helpers.ts";
import { LOREN, SAM } from "../../helpers/in-memory-repository.ts";
import { createSecretBox } from "../../../src/secret-box.ts";

const UNKNOWN = "00000000-0000-4000-8000-0000000000ff";
const KEY = "sk-proj-abcdefghijklmnop1234";
const path = (userId: string, suffix = ""): string => `/users/agent-settings/${userId}${suffix}`;

/**
 * Reads `error.field` from an error response.
 * @param body - Parsed response body.
 */
const errorField = (body: unknown): string | undefined =>
  (body as { error?: { field?: string } } | null)?.error?.field;

describe("GET /users/agent-settings/{userId}", () => {
  test("4. nothing saved returns empty settings", async () => {
    const { call } = createTestApp();
    const result = await call("GET", path(SAM.userId));
    expect(result.status).toBe(200);
    expect(result.body).toEqual({ userId: SAM.userId, model: null, hasApiKey: false, apiKeyHint: null, updatedAt: null });
  });

  test("4. an unknown user returns 404 and a bad id returns 400", async () => {
    const { call } = createTestApp();
    expect((await call("GET", path(UNKNOWN))).status).toBe(404);
    const bad = await call("GET", path("not-a-uuid"));
    expect(bad.status).toBe(400);
    expect(errorCode(bad.body)).toBe("invalid_id");
  });
});

describe("PUT /users/agent-settings/{userId}", () => {
  test("5. saves the model and key; responses show only a hint", async () => {
    const { call } = createTestApp();
    const saved = await call("PUT", path(LOREN.userId), { model: "gpt-5", apiKey: KEY });
    expect(saved.status).toBe(200);
    expect(saved.body).toMatchObject({ userId: LOREN.userId, model: "gpt-5", hasApiKey: true, apiKeyHint: "1234" });
    expect(typeof (saved.body as { updatedAt: unknown }).updatedAt).toBe("string");
    const reread = await call("GET", path(LOREN.userId));
    expect(reread.body).toMatchObject({ model: "gpt-5", hasApiKey: true, apiKeyHint: "1234" });
  });

  test("5. the key is stored encrypted, never as plain text", async () => {
    const { call, repository } = createTestApp();
    await call("PUT", path(LOREN.userId), { model: "gpt-5", apiKey: KEY });
    const encrypted = (await repository.getAgentSettings(LOREN.userId))?.apiKey;
    if (!encrypted) throw new Error("Expected a stored key");
    expect(Buffer.from(encrypted.ciphertext).toString("latin1")).not.toContain("abcdefgh");
    expect(await createSecretBox(TEST_ENCRYPTION_KEY).decrypt(encrypted)).toBe(KEY);
  });

  test("5. no response from the app-facing endpoints contains the key", async () => {
    const { call } = createTestApp();
    const bodies = [
      await call("PUT", path(LOREN.userId), { model: "gpt-5", apiKey: KEY }),
      await call("GET", path(LOREN.userId)),
      await call("PUT", path(LOREN.userId), { model: "gpt-5-mini" }),
      await call("DELETE", path(LOREN.userId, "/api-key")),
    ].map((result) => JSON.stringify(result.body));
    for (const body of bodies) expect(body).not.toContain("abcdefgh");
  });

  test("5. a short key gets no hint", async () => {
    const { call } = createTestApp();
    const saved = await call("PUT", path(LOREN.userId), { model: "gpt-5", apiKey: "sk-short" });
    expect(saved.body).toMatchObject({ hasApiKey: true, apiKeyHint: null });
  });

  test("6. a model-only update keeps the saved key", async () => {
    const { call } = createTestApp();
    await call("PUT", path(LOREN.userId), { model: "gpt-5", apiKey: KEY });
    const updated = await call("PUT", path(LOREN.userId), { model: "gpt-5-mini" });
    expect(updated.body).toMatchObject({ model: "gpt-5-mini", hasApiKey: true, apiKeyHint: "1234" });
    const secret = await call("GET", path(LOREN.userId, "/secret"));
    expect(secret.body).toEqual({ userId: LOREN.userId, model: "gpt-5-mini", apiKey: KEY });
  });

  test("6. a model-only update with no saved key returns 400 naming apiKey", async () => {
    const { call } = createTestApp();
    const result = await call("PUT", path(SAM.userId), { model: "gpt-5" });
    expect(result.status).toBe(400);
    expect(errorField(result.body)).toBe("apiKey");
  });

  test("6. surrounding whitespace is trimmed from the model and key", async () => {
    const { call } = createTestApp();
    await call("PUT", path(LOREN.userId), { model: " gpt-5 ", apiKey: `  ${KEY}\n` });
    const secret = await call("GET", path(LOREN.userId, "/secret"));
    expect(secret.body).toEqual({ userId: LOREN.userId, model: "gpt-5", apiKey: KEY });
  });

  test.each([
    ["a missing model", { apiKey: KEY }, "model"],
    ["a blank model", { model: "  ", apiKey: KEY }, "model"],
    ["a 101-character model", { model: "m".repeat(101), apiKey: KEY }, "model"],
    ["a model with a space", { model: "gpt 5", apiKey: KEY }, "model"],
    ["a non-string model", { model: 5, apiKey: KEY }, "model"],
    ["a blank key", { model: "gpt-5", apiKey: "   " }, "apiKey"],
    ["a key with inner whitespace", { model: "gpt-5", apiKey: "sk-abc def" }, "apiKey"],
    ["a 513-character key", { model: "gpt-5", apiKey: "k".repeat(513) }, "apiKey"],
    ["a non-string key", { model: "gpt-5", apiKey: 42 }, "apiKey"],
    ["an unknown field", { model: "gpt-5", apiKey: KEY, temperature: 1 }, "temperature"],
  ])("7. %s returns 400 naming the field", async (_label, body, field) => {
    const { call } = createTestApp();
    const result = await call("PUT", path(LOREN.userId), body);
    expect(result.status).toBe(400);
    expect(errorCode(result.body)).toBe("validation_failed");
    expect(errorField(result.body)).toBe(field);
  });

  test("7. model IDs with dots, colons, and slashes are accepted", async () => {
    const { call } = createTestApp();
    const result = await call("PUT", path(LOREN.userId), { model: "openai/gpt-5.1:latest", apiKey: KEY });
    expect(result.status).toBe(200);
  });

  test("an unknown user returns 404", async () => {
    const { call } = createTestApp();
    expect((await call("PUT", path(UNKNOWN), { model: "gpt-5", apiKey: KEY })).status).toBe(404);
  });
});

describe("DELETE /users/agent-settings/{userId}/api-key", () => {
  test("8. removes the key and keeps the model; /secret then returns 404", async () => {
    const { call } = createTestApp();
    await call("PUT", path(LOREN.userId), { model: "gpt-5", apiKey: KEY });
    const removed = await call("DELETE", path(LOREN.userId, "/api-key"));
    expect(removed.status).toBe(204);
    const reread = await call("GET", path(LOREN.userId));
    expect(reread.body).toMatchObject({ model: "gpt-5", hasApiKey: false, apiKeyHint: null });
    expect((await call("GET", path(LOREN.userId, "/secret"))).status).toBe(404);
  });

  test("8. removing when nothing is saved is a 204; an unknown user is 404", async () => {
    const { call } = createTestApp();
    expect((await call("DELETE", path(SAM.userId, "/api-key"))).status).toBe(204);
    expect((await call("DELETE", path(UNKNOWN, "/api-key"))).status).toBe(404);
  });
});

describe("GET /users/agent-settings/{userId}/secret", () => {
  test("9. returns the decrypted key and model", async () => {
    const { call } = createTestApp();
    await call("PUT", path(LOREN.userId), { model: "gpt-5", apiKey: KEY });
    const result = await call("GET", path(LOREN.userId, "/secret"));
    expect(result.status).toBe(200);
    expect(result.body).toEqual({ userId: LOREN.userId, model: "gpt-5", apiKey: KEY });
  });

  test("9. no saved key returns 404; an unknown user returns 404", async () => {
    const { call } = createTestApp();
    expect((await call("GET", path(SAM.userId, "/secret"))).status).toBe(404);
    expect((await call("GET", path(UNKNOWN, "/secret"))).status).toBe(404);
  });

  test("9. a key saved under a different encryption key returns 409 api_key_unreadable", async () => {
    const { call, repository } = createTestApp();
    const other = await createSecretBox(new Uint8Array(32).fill(9)).encrypt(KEY);
    await repository.saveAgentSettings(LOREN.userId, { model: "gpt-5", apiKey: { secret: other, hint: "1234" } });
    const result = await call("GET", path(LOREN.userId, "/secret"));
    expect(result.status).toBe(409);
    expect(errorCode(result.body)).toBe("api_key_unreadable");
    expect(JSON.stringify(result.body)).not.toContain("abcdefgh");
  });
});

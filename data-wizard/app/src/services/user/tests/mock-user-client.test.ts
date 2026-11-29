/** Tests for the in-memory mock UserClient (plan cases 1–3a). */
import { describe, expect, test } from "bun:test";
import { ANALYST_SEED as analyst, createMockUserClient } from "../mock-user-client.ts";
import { captureRejection } from "../../../../test/helpers.tsx";

describe("mock UserClient", () => {
  test("1. findByEmail matches ignoring case and surrounding whitespace", async () => {
    const client = createMockUserClient();
    const found = await client.findByEmail(`  ${analyst.email.toUpperCase()}  `);
    expect(found?.id).toBe(analyst.id);
  });

  test("2. findByEmail returns null for an unknown email", async () => {
    const client = createMockUserClient();
    expect(await client.findByEmail("nobody@example.com")).toBeNull();
  });

  test("3. updatePreferences persists and getUser returns the new values", async () => {
    const client = createMockUserClient();
    await client.updatePreferences(analyst.id, { darkMode: true, devMode: true });
    const reloaded = await client.getUser(analyst.id);
    expect(reloaded?.preferences).toEqual({ darkMode: true, devMode: true });
  });

  test("3. updatePreferences rejects for an unknown user", async () => {
    const client = createMockUserClient();
    const error = await captureRejection(client.updatePreferences("missing", { darkMode: true }));
    expect(error).toBeInstanceOf(Error);
  });

  test("3a. saveApiKey stores the key in memory for that user", async () => {
    const client = createMockUserClient();
    const key = "-----BEGIN KEY-----\nabc\n-----END KEY-----";
    await client.saveApiKey(analyst.id, key);
    expect(client.getStoredApiKey(analyst.id)).toBe(key);
  });

  test("3a. saveApiKey rejects for an unknown user", async () => {
    const client = createMockUserClient();
    const error = await captureRejection(client.saveApiKey("missing", "key"));
    expect(error).toBeInstanceOf(Error);
  });

  test("clients do not share state", async () => {
    const first = createMockUserClient();
    const second = createMockUserClient();
    await first.updatePreferences(analyst.id, { darkMode: true });
    expect((await second.getUser(analyst.id))?.preferences.darkMode).toBe(false);
  });
});

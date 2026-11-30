/** Tests for the in-memory mock UserClient (plan cases 1–3, plus mock parity with the service). */
import { describe, expect, test } from "bun:test";
import {
  ANALYST_SEED as analyst,
  createMockUserClient,
  DEMO_CONNECTION_SEED,
  LOREN_SEED,
} from "../mock-user-client.ts";
import { DEFAULT_USER_EMAIL } from "../default-user.ts";
import { captureRejection } from "../../../../tests/helpers/helpers.tsx";

describe("mock UserClient", () => {
  test("1. findByEmail matches ignoring case and surrounding whitespace, and returns userId", async () => {
    const client = createMockUserClient();
    const found = await client.findByEmail(`  ${analyst.email.toUpperCase()}  `);
    expect(found).toEqual({
      userId: analyst.userId,
      firstName: "Avery",
      lastName: "Analyst",
      email: analyst.email,
    });
  });

  test("2. findByEmail returns null for an unknown email", async () => {
    const client = createMockUserClient();
    expect(await client.findByEmail("nobody@example.com")).toBeNull();
  });

  test("3. updatePreferences merges and getPreferences returns the new values", async () => {
    const client = createMockUserClient();
    await client.updatePreferences(analyst.userId, { devMode: true });
    expect(await client.getPreferences(analyst.userId)).toEqual({
      userId: analyst.userId,
      darkMode: false,
      devMode: true,
    });
  });

  test("3. preference calls reject for an unknown user", async () => {
    const client = createMockUserClient();
    expect(await captureRejection(client.updatePreferences("missing", { darkMode: true }))).toBeInstanceOf(Error);
    expect(await captureRejection(client.getPreferences("missing"))).toBeInstanceOf(Error);
  });

  test("the default user matches the database seed", async () => {
    const client = createMockUserClient();
    const loren = await client.findByEmail(DEFAULT_USER_EMAIL);
    expect(loren?.userId).toBe("00000000-0000-4000-8000-000000000001");
    expect(await client.getPreferences(LOREN_SEED.userId)).toMatchObject({ darkMode: true, devMode: false });
    expect(await client.listConnections(LOREN_SEED.userId)).toEqual([DEMO_CONNECTION_SEED]);
  });

  test("connections support create, get, update, and delete", async () => {
    const client = createMockUserClient();
    const created = await client.createConnection({
      userId: analyst.userId,
      name: "Test",
      environment: "test",
      address: "postgresql://example",
    });
    expect(await client.getConnection(created.id)).toEqual(created);
    const updated = await client.updateConnection(created.id, { name: "Prod", environment: "production", address: "x" });
    expect(updated).toEqual({ ...created, name: "Prod", environment: "production", address: "x" });
    expect(await client.deleteConnection(created.id)).toBe(true);
    expect(await client.deleteConnection(created.id)).toBe(false);
    expect(await client.updateConnection(created.id, { name: "a", environment: "demo", address: "b" })).toBeNull();
  });

  test("checkHealth reports ok", async () => {
    expect(await createMockUserClient().checkHealth()).toEqual({ status: "ok", database: "ok" });
  });

  test("clients do not share state", async () => {
    const first = createMockUserClient();
    const second = createMockUserClient();
    await first.updatePreferences(analyst.userId, { darkMode: true });
    expect((await second.getPreferences(analyst.userId)).darkMode).toBe(false);
  });
});

describe("mock UserClient: agent settings", () => {
  test("11. nothing saved returns empty settings", async () => {
    const client = createMockUserClient();
    expect(await client.getAgentSettings(LOREN_SEED.userId)).toEqual({
      userId: LOREN_SEED.userId,
      model: null,
      hasApiKey: false,
      apiKeyHint: null,
      updatedAt: null,
    });
  });

  test("11. saving a key shows a hint, never the key; a model-only save keeps it", async () => {
    const client = createMockUserClient();
    const saved = await client.saveAgentSettings(LOREN_SEED.userId, { model: "gpt-5", apiKey: "sk-proj-1234567890wxyz" });
    expect(saved).toMatchObject({ model: "gpt-5", hasApiKey: true, apiKeyHint: "wxyz" });
    expect(JSON.stringify(saved)).not.toContain("1234567890");
    const modelOnly = await client.saveAgentSettings(LOREN_SEED.userId, { model: "gpt-5-mini" });
    expect(modelOnly).toMatchObject({ model: "gpt-5-mini", hasApiKey: true, apiKeyHint: "wxyz" });
  });

  test("11. a model-only save with no key rejects; removing the key keeps the model", async () => {
    const client = createMockUserClient();
    expect(await captureRejection(client.saveAgentSettings(LOREN_SEED.userId, { model: "gpt-5" }))).toBeInstanceOf(Error);
    await client.saveAgentSettings(LOREN_SEED.userId, { model: "gpt-5", apiKey: "sk-proj-1234567890wxyz" });
    await client.removeAgentApiKey(LOREN_SEED.userId);
    expect(await client.getAgentSettings(LOREN_SEED.userId)).toMatchObject({
      model: "gpt-5",
      hasApiKey: false,
      apiKeyHint: null,
    });
  });

  test("11. agent settings calls reject for an unknown user", async () => {
    const client = createMockUserClient();
    expect(await captureRejection(client.getAgentSettings("00000000-0000-4000-8000-0000000000ff"))).toBeInstanceOf(Error);
  });
});

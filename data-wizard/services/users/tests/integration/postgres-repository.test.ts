/** Integration tests for the Postgres repository (plan cases 18–20). */
import { afterAll, beforeAll, describe, expect, test } from "bun:test";
import type { SQL } from "bun";
import { createPostgresRepository, type PostgresRepository } from "../../src/storage/postgres-repository.ts";
import { HttpError } from "../../src/http.ts";
import {
  config,
  createTempUser,
  deleteTempUsers,
  LOREN_ID,
  openAdminConnection,
  requireDatabase,
} from "../helpers/integration-helpers.ts";

let admin: SQL;
let repository: PostgresRepository;

beforeAll(async () => {
  admin = openAdminConnection();
  await requireDatabase(admin);
  repository = createPostgresRepository(config.database);
});

afterAll(async () => {
  await deleteTempUsers(admin);
  await repository.close();
  await admin.close();
});

describe("Postgres repository", () => {
  test("ping reports the database as up", async () => {
    expect(await repository.ping()).toBe(true);
  });

  test("18. finds Loren Brown by email in any case, with the fixed userId", async () => {
    expect(await repository.findUserByEmail("  LOREN.BROWN@data-wizard.demo ")).toEqual({
      userId: LOREN_ID,
      firstName: "Loren",
      lastName: "Brown",
      email: "loren.brown@data-wizard.demo",
    });
    expect(await repository.getPreferences(LOREN_ID)).toEqual({
      userId: LOREN_ID,
      darkMode: true,
      devMode: false,
    });
  });

  test("18. an unknown email or user is reported as missing", async () => {
    expect(await repository.findUserByEmail("nobody@data-wizard.test")).toBeNull();
    expect(await repository.userExists("00000000-0000-4000-8000-0000000000ff")).toBe(false);
  });

  test("19. preferences and connections round-trip for a temporary user", async () => {
    const { userId } = await createTempUser(admin);
    expect(await repository.userExists(userId)).toBe(true);
    expect(await repository.getPreferences(userId)).toBeNull();

    expect(await repository.upsertPreferences(userId, { devMode: true })).toEqual({
      userId,
      darkMode: false,
      devMode: true,
    });
    expect(await repository.upsertPreferences(userId, { darkMode: true })).toEqual({
      userId,
      darkMode: true,
      devMode: true,
    });

    const created = await repository.createConnection({
      userId,
      name: "Test DB",
      environment: "test",
      address: "postgresql://example/test",
    });
    expect(created.id).toMatch(/^[0-9a-f-]{36}$/);
    expect(await repository.listConnections(userId)).toEqual([created]);
    expect(await repository.getConnection(created.id)).toEqual(created);

    const updated = await repository.updateConnection(created.id, {
      name: "Prod DB",
      environment: "production",
      address: "postgresql://example/prod",
    });
    expect(updated).toEqual({ ...created, name: "Prod DB", environment: "production", address: "postgresql://example/prod" });

    expect(await repository.deleteConnection(created.id)).toBe(true);
    expect(await repository.deleteConnection(created.id)).toBe(false);
    expect(await repository.getConnection(created.id)).toBeNull();
    expect(
      await repository.updateConnection(created.id, { name: "x", environment: "demo", address: "y" }),
    ).toBeNull();
  });

  test("19. deleting a temporary user cascades to its preferences and connections", async () => {
    const { userId } = await createTempUser(admin);
    await repository.upsertPreferences(userId, { darkMode: true });
    const connection = await repository.createConnection({
      userId,
      name: "Cascade",
      environment: "demo",
      address: "postgresql://example",
    });
    await admin`DELETE FROM users WHERE uuid = ${userId}`;
    expect(await repository.getPreferences(userId)).toBeNull();
    expect(await repository.getConnection(connection.id)).toBeNull();
  });

  test("20. a database environment check violation becomes a validation error", async () => {
    const { userId } = await createTempUser(admin);
    let caught: unknown;
    try {
      // Bypasses the service's own validation to reach the database CHECK.
      await repository.createConnection({
        userId,
        name: "Bad",
        environment: "staging" as "demo",
        address: "postgresql://example",
      });
    } catch (error) {
      caught = error;
    }
    expect(caught).toBeInstanceOf(HttpError);
    expect((caught as HttpError).status).toBe(400);
    expect((caught as HttpError).code).toBe("validation_failed");
  });

  test("10. agent settings round-trip for a temporary user; the key is stored only as ciphertext", async () => {
    const { userId } = await createTempUser(admin);
    expect(await repository.getAgentSettings(userId)).toBeNull();

    const secret = { ciphertext: new Uint8Array([1, 2, 3]), iv: new Uint8Array(12).fill(7) };
    const saved = await repository.saveAgentSettings(userId, { model: "gpt-5", apiKey: { secret, hint: "abcd" } });
    expect(saved).toMatchObject({ userId, model: "gpt-5", apiKeyHint: "abcd" });
    expect(Array.from(saved.apiKey?.ciphertext ?? [])).toEqual([1, 2, 3]);
    expect(Array.from(saved.apiKey?.iv ?? [])).toEqual(Array.from(secret.iv));
    expect(Number.isNaN(Date.parse(saved.updatedAt))).toBe(false);

    // A model-only save keeps the key.
    const modelOnly = await repository.saveAgentSettings(userId, { model: "gpt-5-mini" });
    expect(modelOnly.model).toBe("gpt-5-mini");
    expect(Array.from(modelOnly.apiKey?.ciphertext ?? [])).toEqual([1, 2, 3]);

    await repository.clearAgentApiKey(userId);
    const cleared = await repository.getAgentSettings(userId);
    expect(cleared).toMatchObject({ model: "gpt-5-mini", apiKey: null, apiKeyHint: null });
  });

  test("10. saving agent settings for an unknown user is a 404", async () => {
    let caught: unknown;
    try {
      await repository.saveAgentSettings("00000000-0000-4000-8000-0000000000ff", { model: "gpt-5" });
    } catch (error) {
      caught = error;
    }
    expect(caught).toBeInstanceOf(HttpError);
    expect((caught as HttpError).status).toBe(404);
  });
});

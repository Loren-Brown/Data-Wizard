/** Tests for service configuration (plan case 1). */
import { describe, expect, test } from "bun:test";
import { loadConfig } from "../../src/config.ts";

const VALID = {
  USERS_HOST: "127.0.0.1",
  USERS_PORT: "4001",
  CORS_ORIGIN: "http://localhost:3000",
  DB_HOST: "127.0.0.1",
  DB_PORT: "5432",
  DB_USER: "admin",
  DB_PASSWORD: "password",
  DB_NAME: "data-wizard",
  // 32 bytes of 0x01, base64.
  AGENT_SETTINGS_ENCRYPTION_KEY: Buffer.from(new Uint8Array(32).fill(1)).toString("base64"),
};

/**
 * Calls loadConfig and returns the thrown error message.
 * @param env - Environment to load.
 */
function configError(env: Record<string, string | undefined>): string {
  try {
    loadConfig(env);
  } catch (error) {
    return (error as Error).message;
  }
  throw new Error("Expected loadConfig to throw");
}

describe("loadConfig", () => {
  test("reads a complete environment", () => {
    expect(loadConfig(VALID)).toEqual({
      host: "127.0.0.1",
      port: 4001,
      corsOrigin: "http://localhost:3000",
      database: {
        hostname: "127.0.0.1",
        port: 5432,
        username: "admin",
        password: "password",
        database: "data-wizard",
      },
      agentSettingsEncryptionKey: new Uint8Array(32).fill(1),
    });
  });

  test("the committed .env.example is complete", () => {
    expect(() => loadConfig(process.env)).not.toThrow();
  });

  test.each(Object.keys(VALID))("1. a missing %s throws an error naming it", (name) => {
    expect(configError({ ...VALID, [name]: undefined })).toContain(`${name} is not set`);
  });

  test.each([
    ["USERS_PORT", "abc"],
    ["USERS_PORT", "70000"],
    ["DB_PORT", "0"],
  ])("1. an invalid %s (%s) throws an error naming it", (name, value) => {
    expect(configError({ ...VALID, [name]: value })).toContain(`${name} must be a port number`);
  });

  test.each([
    ["not base64", "not base64!"],
    ["16 bytes", Buffer.from(new Uint8Array(16)).toString("base64")],
    ["33 bytes", Buffer.from(new Uint8Array(33)).toString("base64")],
  ])("3. an AGENT_SETTINGS_ENCRYPTION_KEY that is %s throws an error naming it", (_label, value) => {
    expect(configError({ ...VALID, AGENT_SETTINGS_ENCRYPTION_KEY: value })).toContain(
      "AGENT_SETTINGS_ENCRYPTION_KEY must be 32 bytes, base64-encoded",
    );
  });
});

/** Tests for service configuration (plan case 1). */
import { describe, expect, test } from "bun:test";
import { loadConfig } from "../../src/config.ts";

const VALID = {
  WAREHOUSE_HOST: "127.0.0.1",
  WAREHOUSE_PORT: "4002",
  CORS_ORIGIN: "http://localhost:3000",
  USERS_SERVICE_URL: "http://127.0.0.1:4001/",
  TRANSFORM_SERVICE_URL: "http://127.0.0.1:4005/",
  UPSTREAM_TIMEOUT_MS: "5000",
  WAREHOUSE_CONNECT_TIMEOUT_MS: "5000",
  WAREHOUSE_STATEMENT_TIMEOUT_MS: "10000",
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
  test("reads a complete environment and trims the service URLs' trailing slashes", () => {
    expect(loadConfig(VALID)).toEqual({
      host: "127.0.0.1",
      port: 4002,
      corsOrigin: "http://localhost:3000",
      usersServiceUrl: "http://127.0.0.1:4001",
      transformServiceUrl: "http://127.0.0.1:4005",
      upstreamTimeoutMs: 5000,
      warehouse: { connectTimeoutMs: 5000, statementTimeoutMs: 10000 },
    });
  });

  test("the committed .env.example is complete", () => {
    expect(() => loadConfig(process.env)).not.toThrow();
  });

  test.each(Object.keys(VALID))("1. a missing %s throws an error naming it", (name) => {
    expect(configError({ ...VALID, [name]: undefined })).toContain(`${name} is not set`);
  });

  test.each([
    ["WAREHOUSE_PORT", "abc", "must be a port number"],
    ["WAREHOUSE_PORT", "70000", "must be a port number"],
    ["UPSTREAM_TIMEOUT_MS", "soon", "must be a whole number of milliseconds"],
    ["WAREHOUSE_CONNECT_TIMEOUT_MS", "0", "must be a whole number of milliseconds"],
    ["WAREHOUSE_STATEMENT_TIMEOUT_MS", "2.5", "must be a whole number of milliseconds"],
    ["USERS_SERVICE_URL", "localhost:4001", "must be an http(s) URL"],
    ["USERS_SERVICE_URL", "ftp://127.0.0.1", "must be an http(s) URL"],
    ["TRANSFORM_SERVICE_URL", "ftp://127.0.0.1", "must be an http(s) URL"],
  ])("1. an invalid %s (%s) throws an error naming it", (name, value, problem) => {
    const message = configError({ ...VALID, [name]: value });
    expect(message).toContain(name);
    expect(message).toContain(problem);
  });
});

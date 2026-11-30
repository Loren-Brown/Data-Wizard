/** Tests for service configuration. */
import { describe, expect, test } from "bun:test";
import { loadConfig } from "../../src/config.ts";

const VALID = {
  DATA_QUALITY_HOST: "127.0.0.1",
  DATA_QUALITY_PORT: "4004",
  CORS_ORIGIN: "http://localhost:3000",
  USERS_SERVICE_URL: "http://127.0.0.1:4001",
  WAREHOUSE_SERVICE_URL: "http://127.0.0.1:4002",
  AGENT_SERVICE_URL: "http://127.0.0.1:4003/",
  UPSTREAM_TIMEOUT_MS: "5000",
  DQ_TIMEOUT_MS: "120000",
  DQ_FIX_ATTEMPTS: "2",
  DQ_MAX_COLUMNS: "40",
  DQ_SAMPLE_ROWS: "20",
  DQ_BATCH_COLUMNS: "8",
  DQ_CONCURRENCY: "3",
  DQ_SAMPLE_VALUE_CHARS: "60",
  DB_HOST: "127.0.0.1",
  DB_PORT: "5432",
  DB_USER: "admin",
  DB_PASSWORD: "password",
  DB_NAME: "data-wizard",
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
  test("reads a complete environment (120 s timeout, trailing slash dropped)", () => {
    const config = loadConfig(VALID);
    expect(config.agentServiceUrl).toBe("http://127.0.0.1:4003");
    expect(config.evaluation).toEqual({
      timeoutMs: 120000,
      fixAttempts: 2,
      maxColumns: 40,
      sampleRows: 20,
      batchColumns: 8,
      concurrency: 3,
      sampleValueChars: 60,
    });
    expect(config.database).toEqual({ hostname: "127.0.0.1", port: 5432, username: "admin", password: "password", database: "data-wizard" });
  });

  test("the committed .env.example is complete and uses a 120 s timeout", () => {
    expect(loadConfig(process.env).evaluation.timeoutMs).toBe(120000);
  });

  test("the committed speed-up defaults: 20 sample rows, batches of 8, 3 at once, 1 fix attempt", () => {
    expect(loadConfig(process.env).evaluation).toMatchObject({
      sampleRows: 20,
      batchColumns: 8,
      concurrency: 3,
      fixAttempts: 1,
      sampleValueChars: 60,
    });
  });

  test.each(Object.keys(VALID))("a missing %s throws an error naming it", (name) => {
    expect(configError({ ...VALID, [name]: undefined })).toContain(`${name} is not set`);
  });

  test.each([
    ["DATA_QUALITY_PORT", "0"],
    ["DQ_TIMEOUT_MS", "soon"],
    ["DQ_FIX_ATTEMPTS", "-1"],
    ["DQ_MAX_COLUMNS", "0"],
    ["DQ_SAMPLE_ROWS", "101"],
    ["DQ_BATCH_COLUMNS", "0"],
    ["DQ_BATCH_COLUMNS", "41"],
    ["DQ_CONCURRENCY", "11"],
    ["DQ_SAMPLE_VALUE_CHARS", "5"],
  ])("an invalid %s (%s) throws an error naming it", (name, value) => {
    expect(configError({ ...VALID, [name]: value })).toContain(`${name} must be a whole number`);
  });
});

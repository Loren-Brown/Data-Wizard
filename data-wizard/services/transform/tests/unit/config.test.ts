/** Tests for service configuration (transform service plan). */
import { describe, expect, test } from "bun:test";
import { loadConfig } from "../../src/config.ts";

const VALID = {
  TRANSFORM_HOST: "127.0.0.1",
  TRANSFORM_PORT: "4005",
  CORS_ORIGIN: "http://localhost:3000",
  USERS_SERVICE_URL: "http://127.0.0.1:4001",
  WAREHOUSE_SERVICE_URL: "http://127.0.0.1:4002",
  AGENT_SERVICE_URL: "http://127.0.0.1:4003",
  DATA_QUALITY_SERVICE_URL: "http://127.0.0.1:4004/",
  UPSTREAM_TIMEOUT_MS: "5000",
  TF_TIMEOUT_MS: "180000",
  TF_FIX_ATTEMPTS: "2",
  TF_SAMPLE_ROWS: "20",
  TF_SAMPLE_VALUE_CHARS: "60",
  TF_CHECK_ROWS: "100",
  TF_MAX_SQL_CHARS: "20000",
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
  test("reads a complete environment (trailing slash dropped)", () => {
    const config = loadConfig(VALID);
    expect(config.port).toBe(4005);
    expect(config.dataQualityServiceUrl).toBe("http://127.0.0.1:4004");
    expect(config.fix).toEqual({ timeoutMs: 180000, fixAttempts: 2, sampleRows: 20, sampleValueChars: 60, checkRows: 100, maxSqlChars: 20000 });
    expect(config.database).toEqual({ hostname: "127.0.0.1", port: 5432, username: "admin", password: "password", database: "data-wizard" });
  });

  test("the committed .env.example is complete: port 4005, 180 s fixes, 2 fix attempts", () => {
    const config = loadConfig(process.env);
    expect(config.port).toBe(4005);
    expect(config.fix.timeoutMs).toBe(180000);
    expect(config.fix.fixAttempts).toBe(2);
  });

  test.each(Object.keys(VALID))("a missing %s throws an error naming it", (name) => {
    expect(configError({ ...VALID, [name]: undefined })).toContain(`${name} is not set`);
  });

  test.each([
    ["TRANSFORM_PORT", "0"],
    ["TF_TIMEOUT_MS", "soon"],
    ["TF_FIX_ATTEMPTS", "11"],
    ["TF_SAMPLE_ROWS", "101"],
    ["TF_CHECK_ROWS", "0"],
    ["TF_MAX_SQL_CHARS", "50"],
  ])("an invalid %s (%s) throws an error naming it", (name, value) => {
    expect(configError({ ...VALID, [name]: value })).toContain(`${name} must be a whole number`);
  });

  test("a non-http data quality URL throws", () => {
    expect(configError({ ...VALID, DATA_QUALITY_SERVICE_URL: "ftp://x" })).toContain("DATA_QUALITY_SERVICE_URL must be an http(s) URL");
  });
});

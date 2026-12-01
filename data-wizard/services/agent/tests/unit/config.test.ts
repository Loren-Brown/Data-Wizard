/** Tests for service configuration (agent plan case 17). */
import { describe, expect, test } from "bun:test";
import { loadConfig } from "../../src/config.ts";

const VALID = {
  AGENT_HOST: "127.0.0.1",
  AGENT_PORT: "4003",
  CORS_ORIGIN: "http://localhost:3000",
  USERS_SERVICE_URL: "http://127.0.0.1:4001/",
  WAREHOUSE_SERVICE_URL: "http://127.0.0.1:4002",
  MODEL_API_BASE_URL: "https://openrouter.ai/api/v1/",
  UPSTREAM_TIMEOUT_MS: "5000",
  AGENT_MAX_TURNS: "10",
  AGENT_INSPECTOR_MAX_TURNS: "20",
  AGENT_TRANSFORMER_MAX_TURNS: "12",
  AGENT_SESSION_TTL_MINUTES: "60",
  AGENT_QUERY_ROW_LIMIT: "200",
  AGENT_QUERY_TIMEOUT_MS: "10000",
  AGENT_TOOL_OUTPUT_MAX_CHARS: "20000",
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
  test("reads a complete environment and drops trailing slashes from URLs", () => {
    expect(loadConfig(VALID)).toEqual({
      host: "127.0.0.1",
      port: 4003,
      corsOrigin: "http://localhost:3000",
      usersServiceUrl: "http://127.0.0.1:4001",
      warehouseServiceUrl: "http://127.0.0.1:4002",
      modelApiBaseUrl: "https://openrouter.ai/api/v1",
      upstreamTimeoutMs: 5000,
      maxTurns: 10,
      inspectorMaxTurns: 20,
      transformerMaxTurns: 12,
      sessionTtlMinutes: 60,
      tools: { queryRowLimit: 200, queryTimeoutMs: 10000, toolOutputMaxChars: 20000 },
    });
  });

  test("the committed .env.example is complete", () => {
    expect(() => loadConfig(process.env)).not.toThrow();
  });

  test("the committed Inspector turn limit is 8 (speed-up plan)", () => {
    expect(loadConfig(process.env).inspectorMaxTurns).toBe(8);
  });

  test("the committed transformer turn limit is 10 (transform service plan)", () => {
    expect(loadConfig(process.env).transformerMaxTurns).toBe(10);
  });

  test.each(Object.keys(VALID))("17. a missing %s throws an error naming it", (name) => {
    expect(configError({ ...VALID, [name]: undefined })).toContain(`${name} is not set`);
  });

  test.each([
    ["AGENT_PORT", "70000"],
    ["AGENT_MAX_TURNS", "0"],
    ["AGENT_SESSION_TTL_MINUTES", "1.5"],
    ["AGENT_QUERY_ROW_LIMIT", "lots"],
    ["AGENT_TOOL_OUTPUT_MAX_CHARS", "10"],
  ])("17. an invalid %s (%s) throws an error naming it", (name, value) => {
    expect(configError({ ...VALID, [name]: value })).toContain(`${name} must be a whole number`);
  });

  test.each(["USERS_SERVICE_URL", "WAREHOUSE_SERVICE_URL", "MODEL_API_BASE_URL"])("17. a non-http %s throws", (name) => {
    expect(configError({ ...VALID, [name]: "ftp://example" })).toContain(`${name} must be an http(s) URL`);
  });
});

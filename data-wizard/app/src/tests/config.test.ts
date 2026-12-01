/** Tests for browser configuration loading. */
import { afterEach, describe, expect, test } from "bun:test";
import { loadConfig } from "../config.ts";
import { EnvConfigError } from "../env-errors.ts";

const saved = {
  mock: process.env.PUBLIC_USE_MOCK_SERVICES,
  url: process.env.PUBLIC_USER_SERVICE_URL,
  warehouseUrl: process.env.PUBLIC_WAREHOUSE_SERVICE_URL,
  agentUrl: process.env.PUBLIC_AGENT_SERVICE_URL,
  dataQualityUrl: process.env.PUBLIC_DATA_QUALITY_SERVICE_URL,
  transformUrl: process.env.PUBLIC_TRANSFORM_SERVICE_URL,
  repositoryUrl: process.env.PUBLIC_REPOSITORY_URL,
};

afterEach(() => {
  process.env.PUBLIC_USE_MOCK_SERVICES = saved.mock;
  process.env.PUBLIC_USER_SERVICE_URL = saved.url;
  process.env.PUBLIC_WAREHOUSE_SERVICE_URL = saved.warehouseUrl;
  process.env.PUBLIC_AGENT_SERVICE_URL = saved.agentUrl;
  process.env.PUBLIC_DATA_QUALITY_SERVICE_URL = saved.dataQualityUrl;
  process.env.PUBLIC_TRANSFORM_SERVICE_URL = saved.transformUrl;
  process.env.PUBLIC_REPOSITORY_URL = saved.repositoryUrl;
});

/**
 * Calls loadConfig and returns the thrown error.
 * @throws When loadConfig does not throw.
 */
function configError(): unknown {
  try {
    loadConfig();
  } catch (error) {
    return error;
  }
  throw new Error("Expected loadConfig to throw");
}

describe("loadConfig", () => {
  test("reads the .env.example values loaded by the test preload (real services)", () => {
    expect(loadConfig()).toEqual({
      useMockServices: false,
      userServiceUrl: "http://localhost:4001",
      warehouseServiceUrl: "http://localhost:4002",
      agentServiceUrl: "http://localhost:4003",
      dataQualityServiceUrl: "http://localhost:4004",
      transformServiceUrl: "http://localhost:4005",
      repositoryUrl: "https://github.com/Loren-Brown/Golden-Analytics-Take-Home/blob/main",
    });
  });

  test("reads explicit values", () => {
    process.env.PUBLIC_USE_MOCK_SERVICES = "FALSE";
    process.env.PUBLIC_USER_SERVICE_URL = "http://users.internal:9000";
    process.env.PUBLIC_WAREHOUSE_SERVICE_URL = "http://warehouse.internal:9001";
    process.env.PUBLIC_AGENT_SERVICE_URL = "http://agent.internal:9002";
    process.env.PUBLIC_DATA_QUALITY_SERVICE_URL = "http://dq.internal:9003";
    process.env.PUBLIC_TRANSFORM_SERVICE_URL = "http://tf.internal:9005";
    process.env.PUBLIC_REPOSITORY_URL = "https://git.example/repo/blob/dev";
    expect(loadConfig()).toEqual({
      useMockServices: false,
      userServiceUrl: "http://users.internal:9000",
      warehouseServiceUrl: "http://warehouse.internal:9001",
      agentServiceUrl: "http://agent.internal:9002",
      dataQualityServiceUrl: "http://dq.internal:9003",
      transformServiceUrl: "http://tf.internal:9005",
      repositoryUrl: "https://git.example/repo/blob/dev",
    });
  });

  test("a missing PUBLIC_USE_MOCK_SERVICES throws an error naming it", () => {
    delete process.env.PUBLIC_USE_MOCK_SERVICES;
    const error = configError();
    expect(error).toBeInstanceOf(EnvConfigError);
    expect((error as Error).message).toContain("PUBLIC_USE_MOCK_SERVICES is not set");
  });

  test("a missing PUBLIC_USER_SERVICE_URL throws an error naming it", () => {
    delete process.env.PUBLIC_USER_SERVICE_URL;
    const error = configError();
    expect(error).toBeInstanceOf(EnvConfigError);
    expect((error as Error).message).toContain("PUBLIC_USER_SERVICE_URL is not set");
  });

  test("a missing PUBLIC_WAREHOUSE_SERVICE_URL throws an error naming it", () => {
    delete process.env.PUBLIC_WAREHOUSE_SERVICE_URL;
    const error = configError();
    expect(error).toBeInstanceOf(EnvConfigError);
    expect((error as Error).message).toContain("PUBLIC_WAREHOUSE_SERVICE_URL is not set");
  });

  test("a missing PUBLIC_AGENT_SERVICE_URL throws an error naming it", () => {
    delete process.env.PUBLIC_AGENT_SERVICE_URL;
    const error = configError();
    expect(error).toBeInstanceOf(EnvConfigError);
    expect((error as Error).message).toContain("PUBLIC_AGENT_SERVICE_URL is not set");
  });

  test("a missing PUBLIC_REPOSITORY_URL throws an error naming it", () => {
    delete process.env.PUBLIC_REPOSITORY_URL;
    expect((configError() as Error).message).toContain("PUBLIC_REPOSITORY_URL is not set");
  });

  test("a missing PUBLIC_TRANSFORM_SERVICE_URL throws an error naming it", () => {
    delete process.env.PUBLIC_TRANSFORM_SERVICE_URL;
    expect((configError() as Error).message).toContain("PUBLIC_TRANSFORM_SERVICE_URL is not set");
  });

  test("a missing PUBLIC_DATA_QUALITY_SERVICE_URL throws an error naming it", () => {
    delete process.env.PUBLIC_DATA_QUALITY_SERVICE_URL;
    expect((configError() as Error).message).toContain("PUBLIC_DATA_QUALITY_SERVICE_URL is not set");
  });

  test("an empty value counts as missing", () => {
    process.env.PUBLIC_USER_SERVICE_URL = "  ";
    expect((configError() as Error).message).toContain("PUBLIC_USER_SERVICE_URL is not set");
  });

  test("a non-boolean mock flag throws", () => {
    process.env.PUBLIC_USE_MOCK_SERVICES = "yes";
    expect((configError() as Error).message).toContain('must be "true" or "false"');
  });
});

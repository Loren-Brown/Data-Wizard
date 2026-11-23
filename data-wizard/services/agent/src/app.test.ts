import { describe, expect, test } from "bun:test";
import { withServer } from "@data-wizard/service-common";
import { createApp } from "./app";
import { createLlmClient } from "./client";
import { loadConfig } from "./config";

describe("agent service", () => {
  test("GET /health reports the agent service", async () => {
    await withServer(createApp(loadConfig({})), async (url) => {
      const res = await fetch(`${url}/health`);
      expect(res.status).toBe(200);
      expect(await res.json()).toEqual({ status: "ok", service: "agent", dependencies: {} });
    });
  });

  test("config defaults to port 4001 and OpenRouter", () => {
    const config = loadConfig({});
    expect(config.PORT).toBe(4001);
    expect(config.OPENROUTER_BASE_URL).toBe("https://openrouter.ai/api/v1");
    expect(config.OPENROUTER_MODEL).toBeTruthy();
  });

  test("createLlmClient targets OpenRouter without making a request", () => {
    const client = createLlmClient(loadConfig({ OPENROUTER_API_KEY: "test-key" }));
    expect(client.baseURL).toBe("https://openrouter.ai/api/v1");
  });

  test("createLlmClient fails clearly without an API key", () => {
    expect(() => createLlmClient(loadConfig({}))).toThrow(/OPENROUTER_API_KEY/);
  });
});

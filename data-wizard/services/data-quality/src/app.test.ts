import { describe, expect, test } from "bun:test";
import { withServer } from "@data-wizard/service-common";
import { UNREACHABLE_URL, withFakeTrino } from "@data-wizard/service-common/testing";
import { createApp } from "./app";
import { createTrinoClient } from "./client";
import { loadConfig } from "./config";

describe("data-quality service", () => {
  test("GET /health is ok when Trino is up", async () => {
    await withFakeTrino(false, async (trinoUrl) => {
      await withServer(createApp(loadConfig({ TRINO_URL: trinoUrl })), async (url) => {
        const res = await fetch(`${url}/health`);
        expect(res.status).toBe(200);
        const body = await res.json();
        expect(body.service).toBe("data-quality");
        expect(body.dependencies.trino.status).toBe("ok");
      });
    });
  });

  test("GET /health is degraded while Trino is starting", async () => {
    await withFakeTrino(true, async (trinoUrl) => {
      await withServer(createApp(loadConfig({ TRINO_URL: trinoUrl })), async (url) => {
        const res = await fetch(`${url}/health`);
        expect(res.status).toBe(503);
        expect((await res.json()).dependencies.trino.error).toContain("starting");
      });
    });
  });

  test("GET /health is degraded when Trino is unreachable", async () => {
    await withServer(createApp(loadConfig({ TRINO_URL: UNREACHABLE_URL })), async (url) => {
      const res = await fetch(`${url}/health`);
      expect(res.status).toBe(503);
      expect((await res.json()).dependencies.trino.status).toBe("down");
    });
  });

  test("config defaults to port 4005 and the warehouse catalog", () => {
    const config = loadConfig({});
    expect(config.PORT).toBe(4005);
    expect(config.TRINO_URL).toBe("http://localhost:8080");
    expect(config.TRINO_CATALOG).toBe("warehouse");
  });

  test("createTrinoClient constructs without connecting", () => {
    expect(createTrinoClient(loadConfig({}))).toBeDefined();
  });
});

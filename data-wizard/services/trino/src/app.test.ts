import { describe, expect, test } from "bun:test";
import { withServer } from "@data-wizard/service-common";
import { UNREACHABLE_URL, withFakeTrino } from "@data-wizard/service-common/testing";
import { createApp } from "./app";
import { createTrinoClient } from "./client";
import { loadConfig } from "./config";

describe("trino service", () => {
  test("GET /health is ok when Trino is up", async () => {
    await withFakeTrino(false, async (trinoUrl) => {
      await withServer(createApp(loadConfig({ TRINO_URL: trinoUrl })), async (url) => {
        const res = await fetch(`${url}/health`);
        expect(res.status).toBe(200);
        const body = await res.json();
        expect(body.service).toBe("trino");
        expect(body.dependencies.trino.status).toBe("ok");
      });
    });
  });

  test("GET /health is degraded when Trino is unreachable", async () => {
    await withServer(createApp(loadConfig({ TRINO_URL: UNREACHABLE_URL })), async (url) => {
      const res = await fetch(`${url}/health`);
      expect(res.status).toBe(503);
      const body = await res.json();
      expect(body.status).toBe("degraded");
      expect(body.dependencies.trino.status).toBe("down");
      expect(body.dependencies.trino.error).toBeTruthy();
    });
  });

  test("config defaults to port 4002 and the local memory catalog", () => {
    const config = loadConfig({});
    expect(config.PORT).toBe(4002);
    expect(config.TRINO_URL).toBe("http://localhost:8080");
    expect(config.TRINO_CATALOG).toBe("memory");
    expect(config.TRINO_SCHEMA).toBe("default");
  });

  test("createTrinoClient constructs without connecting", () => {
    expect(createTrinoClient(loadConfig({}))).toBeDefined();
  });
});

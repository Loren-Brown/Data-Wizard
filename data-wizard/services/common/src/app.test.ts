import { describe, expect, test } from "bun:test";
import { z } from "zod";
import { createServiceApp, parseConfig, withServer } from "./index";

describe("createServiceApp", () => {
  test("serves a health route with the service name", async () => {
    await withServer(createServiceApp("demo"), async (url) => {
      const res = await fetch(`${url}/health`);
      expect(res.status).toBe(200);
      expect(await res.json()).toEqual({ status: "ok", service: "demo", dependencies: {} });
    });
  });

  test("returns JSON 404 for unknown routes", async () => {
    await withServer(createServiceApp("demo"), async (url) => {
      const res = await fetch(`${url}/nope`);
      expect(res.status).toBe(404);
      expect(await res.json()).toEqual({ error: "Not Found" });
    });
  });

  test("applies the configure callback", async () => {
    const app = createServiceApp("demo", {
      configure: (a) => a.get("/ping", (_req, res) => res.send("pong")),
    });
    await withServer(app, async (url) => {
      expect(await (await fetch(`${url}/ping`)).text()).toBe("pong");
    });
  });
});

describe("dependency health checks", () => {
  test("reports ok with latency when all checks pass", async () => {
    const app = createServiceApp("demo", { checks: { db: async () => undefined } });
    await withServer(app, async (url) => {
      const res = await fetch(`${url}/health`);
      expect(res.status).toBe(200);
      const body = await res.json();
      expect(body.status).toBe("ok");
      expect(body.dependencies.db.status).toBe("ok");
      expect(typeof body.dependencies.db.latencyMs).toBe("number");
    });
  });

  test("reports 503 degraded with the error when a check throws", async () => {
    const app = createServiceApp("demo", {
      checks: {
        db: async () => undefined,
        trino: async () => {
          throw new Error("connection refused");
        },
      },
    });
    await withServer(app, async (url) => {
      const res = await fetch(`${url}/health`);
      expect(res.status).toBe(503);
      const body = await res.json();
      expect(body.status).toBe("degraded");
      expect(body.dependencies.db.status).toBe("ok");
      expect(body.dependencies.trino).toEqual({ status: "down", error: "connection refused" });
    });
  });

  test("reports a slow check as timed out", async () => {
    const app = createServiceApp("demo", {
      checkTimeoutMs: 20,
      checks: { slow: () => new Promise((resolve) => setTimeout(resolve, 500)) },
    });
    await withServer(app, async (url) => {
      const res = await fetch(`${url}/health`);
      expect(res.status).toBe(503);
      const body = await res.json();
      expect(body.dependencies.slow.status).toBe("down");
      expect(body.dependencies.slow.error).toContain("timed out");
    });
  });
});

describe("parseConfig", () => {
  const schema = z.object({ NAME: z.string().default("x") });

  test("coerces PORT and applies the default", () => {
    expect(parseConfig(schema, 4100, { PORT: "4200" })).toEqual({ PORT: 4200, NAME: "x" });
    expect(parseConfig(schema, 4100, {}).PORT).toBe(4100);
  });

  test("throws a readable error for an invalid PORT", () => {
    expect(() => parseConfig(schema, 4100, { PORT: "abc" })).toThrow(/PORT/);
  });
});

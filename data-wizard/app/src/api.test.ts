import { describe, expect, test } from "bun:test";
import { json, mockFetch } from "../test/fetch-mock";
import { LOREN } from "../test/fetch-mock";
import {
  checkServiceHealth,
  fetchUser,
  fetchWarehouseSchemas,
  fetchWarehouseStatus,
  fetchWarehouses,
  updatePreferences,
} from "./api";

describe("checkServiceHealth", () => {
  test("returns healthy with latency on 200", async () => {
    mockFetch({ "/api/agent/health": () => json({ status: "ok", service: "agent", dependencies: {} }) });
    const health = await checkServiceHealth("agent");
    expect(health.state).toBe("healthy");
    expect(typeof health.latencyMs).toBe("number");
    expect(health.errors).toEqual([]);
  });

  test("returns degraded with dependency errors on a 503 degraded body", async () => {
    mockFetch({
      "/api/warehouse/health": () =>
        json(
          {
            status: "degraded",
            service: "warehouse",
            dependencies: { postgres: { status: "down", error: "connection refused" } },
          },
          503,
        ),
    });
    const health = await checkServiceHealth("warehouse");
    expect(health.state).toBe("degraded");
    expect(health.errors).toEqual(["postgres: connection refused"]);
  });

  test("returns unreachable when fetch rejects", async () => {
    mockFetch({});
    const health = await checkServiceHealth("user");
    expect(health.state).toBe("unreachable");
    expect(health.errors.length).toBe(1);
  });

  test("returns unreachable on other non-200 responses", async () => {
    mockFetch({ "/api/user/health": () => new Response("Bad Gateway", { status: 502 }) });
    expect((await checkServiceHealth("user")).state).toBe("unreachable");
  });
});

describe("warehouse api", () => {
  test("calls the expected warehouse service URLs", async () => {
    const fetchMock = mockFetch({
      "/api/warehouse/warehouses": () => json([]),
      "/api/warehouse/warehouses/w1/status": () => json({ id: "w1", status: "offline", checkedAt: "" }),
      "/api/warehouse/warehouses/w1/schemas": () => json([]),
    });
    await fetchWarehouses();
    await fetchWarehouseStatus("w1");
    await fetchWarehouseSchemas("w1");
    const urls = fetchMock.mock.calls.map(([input]) => String(input));
    expect(urls).toEqual([
      "/api/warehouse/warehouses",
      "/api/warehouse/warehouses/w1/status",
      "/api/warehouse/warehouses/w1/schemas",
    ]);
  });

  test("fetchWarehouseSchemas throws the service error when offline", async () => {
    mockFetch({ "/api/warehouse/warehouses/w1/schemas": () => json({ error: "Warehouse offline" }, 503) });
    await expect(fetchWarehouseSchemas("w1")).rejects.toThrow("Warehouse offline");
  });
});

describe("user api", () => {
  test("fetchUser and updatePreferences call the expected user service URLs", async () => {
    const email = encodeURIComponent(LOREN.email);
    const fetchMock = mockFetch({
      [`/api/user/users/${email}`]: () => json(LOREN),
      [`PUT /api/user/users/${email}/preferences`]: () => json({ darkMode: false, devMode: true }),
    });
    expect(await fetchUser(LOREN.email)).toEqual(LOREN);
    expect(await updatePreferences(LOREN.email, { darkMode: false })).toEqual({ darkMode: false, devMode: true });
    expect(fetchMock.mock.calls.map(([input, init]) => [String(input), init?.method ?? "GET"])).toEqual([
      [`/api/user/users/${email}`, "GET"],
      [`/api/user/users/${email}/preferences`, "PUT"],
    ]);
  });
});

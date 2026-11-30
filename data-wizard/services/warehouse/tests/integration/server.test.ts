/**
 * Full HTTP through Bun.serve with the real users service and demo-warehouse
 * (plan case 18). Needs the Postgres container and the users service running.
 */
import { afterAll, beforeAll, describe, expect, test } from "bun:test";
import type { Server } from "bun";
import { createApp } from "../../src/app.ts";
import { createSqlWarehouseGateway } from "../../src/gateway/sql-warehouse-gateway.ts";
import { createHttpUsersClient } from "../../src/clients/users-client.ts";
import { config, LOREN_ID, requireUsersService, requireWarehouse } from "../helpers/integration-helpers.ts";

const warehouses = createSqlWarehouseGateway(config.warehouse);
let server: Server<undefined> | undefined;
let baseUrl = "";

beforeAll(async () => {
  await requireWarehouse();
  await requireUsersService();
  const users = createHttpUsersClient({ baseUrl: config.usersServiceUrl, timeoutMs: config.upstreamTimeoutMs });
  const app = createApp({ users, warehouses, corsOrigin: config.corsOrigin });
  server = Bun.serve({ hostname: "127.0.0.1", port: 0, fetch: app.handle });
  baseUrl = server.url.toString().replace(/\/$/, "");
});

afterAll(async () => {
  await server?.stop(true);
  await warehouses.close();
});

/**
 * GETs or POSTs JSON and parses the reply.
 * @param path - Request path.
 * @param body - JSON body; sends a POST when given.
 */
async function request(path: string, body?: unknown): Promise<{ status: number; body: unknown }> {
  const init: RequestInit =
    body === undefined
      ? {}
      : { method: "POST", body: JSON.stringify(body), headers: { "Content-Type": "application/json" } };
  const response = await fetch(`${baseUrl}${path}`, init);
  const parsed: unknown = await response.json();
  return { status: response.status, body: parsed };
}

describe("warehouse service over HTTP", () => {
  test("18. health, list, describe, and sample work end to end", async () => {
    expect(await request("/warehouse/health")).toEqual({ status: 200, body: { status: "ok", usersService: "ok" } });

    const list = await request(`/warehouse/${LOREN_ID}`);
    expect(list.status).toBe(200);
    const demo = (list.body as { warehouses: { warehouseConnectionId: string; name: string }[] }).warehouses.find(
      (warehouse) => warehouse.name === "Demo Warehouse",
    );
    if (!demo) throw new Error("Loren has no Demo Warehouse connection");

    const description = await request(`/warehouse/description/${demo.warehouseConnectionId}`);
    expect(description.status).toBe(200);
    const schemas = (description.body as { schemas: { name: string }[] }).schemas.map((schema) => schema.name);
    expect(schemas).toEqual(["employee", "movie", "olympic"]);

    const sample = await request("/warehouse/data", {
      warehouseConnectionId: demo.warehouseConnectionId,
      schema: "movie",
      table: "movies",
      sampleLimit: 3,
    });
    expect(sample.status).toBe(200);
    expect((sample.body as { rows: unknown[] }).rows).toHaveLength(3);
  });

  test("18. a CORS preflight from the app's origin succeeds", async () => {
    const response = await fetch(`${baseUrl}/warehouse/data`, {
      method: "OPTIONS",
      headers: { Origin: config.corsOrigin, "Access-Control-Request-Method": "POST" },
    });
    expect(response.status).toBe(204);
    expect(response.headers.get("Access-Control-Allow-Origin")).toBe(config.corsOrigin);
  });
});

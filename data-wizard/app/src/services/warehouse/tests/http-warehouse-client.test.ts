/** Tests for the HTTP warehouse service client (plan case 19). */
import { describe, expect, test } from "bun:test";
import { createHttpWarehouseClient, WarehouseServiceError } from "../http-warehouse-client.ts";
import type { Warehouse, WarehouseDescription } from "../types.ts";

const BASE = "http://warehouse.test:4002";
const USER_ID = "00000000-0000-4000-8000-000000000001";
const CONNECTION_ID = "00000000-0000-4000-8000-0000000000c1";

/** A recorded request. */
interface Sent {
  method: string;
  url: string;
  body: unknown;
}

/**
 * Builds a client whose fetch returns a canned response and records requests.
 * @param status - Status to respond with.
 * @param body - JSON body to respond with (`undefined` for none).
 */
function clientReturning(status: number, body?: unknown) {
  const sent: Sent[] = [];
  const fetchStub = (input: string, init?: RequestInit): Promise<Response> => {
    const raw = typeof init?.body === "string" ? init.body : undefined;
    sent.push({
      method: init?.method ?? "GET",
      url: input,
      body: raw === undefined ? undefined : (JSON.parse(raw) as unknown),
    });
    const text = body === undefined ? null : JSON.stringify(body);
    return Promise.resolve(new Response(text, { status, headers: { "Content-Type": "application/json" } }));
  };
  return { client: createHttpWarehouseClient(`${BASE}/`, fetchStub), sent };
}

/** A client whose fetch always fails like a network error. */
function clientOffline() {
  return createHttpWarehouseClient(BASE, () => Promise.reject(new TypeError("Failed to fetch")));
}

/**
 * Awaits a promise expected to reject and returns the error.
 * @param promise - Promise that should reject.
 */
async function rejection(promise: Promise<unknown>): Promise<unknown> {
  try {
    await promise;
  } catch (error) {
    return error;
  }
  throw new Error("Expected a rejection");
}

describe("createHttpWarehouseClient", () => {
  test("19. listWarehouses GETs /warehouse/{userId} and unwraps the list", async () => {
    const warehouses: Warehouse[] = [{ warehouseConnectionId: CONNECTION_ID, name: "Demo Warehouse", environment: "demo" }];
    const { client, sent } = clientReturning(200, { warehouses });
    expect(await client.listWarehouses(USER_ID)).toEqual(warehouses);
    expect(sent).toEqual([{ method: "GET", url: `${BASE}/warehouse/${USER_ID}`, body: undefined }]);
  });

  test("19. describeWarehouse GETs /warehouse/description/{id}", async () => {
    const description: WarehouseDescription = {
      warehouseConnectionId: CONNECTION_ID,
      name: "Demo",
      environment: "demo",
      schemas: [],
    };
    const { client, sent } = clientReturning(200, description);
    expect(await client.describeWarehouse(CONNECTION_ID)).toEqual(description);
    expect(sent[0]?.url).toBe(`${BASE}/warehouse/description/${CONNECTION_ID}`);
  });

  test("describeWarehouse with view=virtual adds ?view=virtual (transform service plan)", async () => {
    const { client, sent } = clientReturning(200, { warehouseConnectionId: CONNECTION_ID, name: "Demo", environment: "demo", schemas: [] });
    await client.describeWarehouse(CONNECTION_ID, "virtual");
    expect(sent[0]?.url).toBe(`${BASE}/warehouse/description/${CONNECTION_ID}?view=virtual`);
  });

  test("19. sampleData POSTs the request as JSON to /warehouse/data", async () => {
    const request = { warehouseConnectionId: CONNECTION_ID, schema: "movie", table: "movies", sampleLimit: 5 };
    const sample = { ...request, columns: ["movie_id"], rows: [{ movie_id: 1 }] };
    const { client, sent } = clientReturning(200, sample);
    expect(await client.sampleData(request)).toEqual(sample);
    expect(sent).toEqual([{ method: "POST", url: `${BASE}/warehouse/data`, body: request }]);
  });

  test("19. an error reply throws WarehouseServiceError with the status, code, and field", async () => {
    const { client } = clientReturning(400, {
      error: { code: "validation_failed", message: "sampleLimit must be…", field: "sampleLimit" },
    });
    const error = await rejection(
      client.sampleData({ warehouseConnectionId: CONNECTION_ID, schema: "a", table: "b", sampleLimit: 0 }),
    );
    expect(error).toBeInstanceOf(WarehouseServiceError);
    expect(error).toMatchObject({ status: 400, code: "validation_failed", field: "sampleLimit" });
  });

  test("19. a 502 keeps the service's message", async () => {
    const { client } = clientReturning(502, {
      error: { code: "warehouse_unavailable", message: "Warehouse unavailable: connection refused" },
    });
    const error = await rejection(client.describeWarehouse(CONNECTION_ID));
    expect(error).toMatchObject({ status: 502, code: "warehouse_unavailable" });
    expect((error as Error).message).toBe("Warehouse unavailable: connection refused");
  });

  test("19. a network failure throws network_error with status 0", async () => {
    const error = await rejection(clientOffline().listWarehouses(USER_ID));
    expect(error).toMatchObject({ status: 0, code: "network_error" });
  });

  test("19. checkHealth returns the service's result on 200 and 503", async () => {
    expect(await clientReturning(200, { status: "ok", usersService: "ok" }).client.checkHealth()).toEqual({
      status: "ok",
      usersService: "ok",
    });
    expect(
      await clientReturning(503, { status: "unavailable", usersService: "unreachable" }).client.checkHealth(),
    ).toEqual({ status: "unavailable", usersService: "unreachable" });
  });

  test("19. checkHealth never rejects: offline or garbage replies are unavailable/unknown", async () => {
    expect(await clientOffline().checkHealth()).toEqual({ status: "unavailable", usersService: "unknown" });
    expect(await clientReturning(500, { nope: true }).client.checkHealth()).toEqual({
      status: "unavailable",
      usersService: "unknown",
    });
  });
});

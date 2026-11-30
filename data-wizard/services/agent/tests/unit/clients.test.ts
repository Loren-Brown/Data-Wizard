/** Tests for the users and warehouse service clients (agent plan cases 18, 22, 24). */
import { describe, expect, test } from "bun:test";
import { HttpError } from "../../src/http.ts";
import { createHttpUsersClient } from "../../src/users-client.ts";
import { createHttpWarehouseClient } from "../../src/warehouse-client.ts";
import { CONNECTION, DESCRIPTION, LOREN_ID } from "../helpers/fakes.ts";

/**
 * Builds a fetch stub that answers each call with a canned reply and records URLs.
 * @param status - Status to answer with.
 * @param body - JSON body, or `undefined` for none.
 */
function stub(status: number, body?: unknown) {
  const urls: string[] = [];
  const fetchFn = (input: string): Promise<Response> => {
    urls.push(input);
    return Promise.resolve(new Response(body === undefined ? null : JSON.stringify(body), { status }));
  };
  return { fetchFn, urls };
}

/** A fetch stub that always fails like a network error. */
const offline = (): Promise<Response> => Promise.reject(new TypeError("fetch failed"));

/**
 * Awaits a promise expected to reject with an HttpError.
 * @param promise - Promise that should reject.
 */
async function httpError(promise: Promise<unknown>): Promise<HttpError> {
  try {
    await promise;
  } catch (error) {
    if (error instanceof HttpError) return error;
    throw error;
  }
  throw new Error("Expected a rejection");
}

describe("users client", () => {
  test("getConnection returns the connection, or null on 404", async () => {
    const found = stub(200, CONNECTION);
    const client = createHttpUsersClient({ baseUrl: "http://users", timeoutMs: 100, fetchFn: found.fetchFn });
    expect(await client.getConnection(CONNECTION.id)).toEqual(CONNECTION);
    expect(found.urls).toEqual([`http://users/users/connection/${CONNECTION.id}`]);
    const missing = createHttpUsersClient({ baseUrl: "http://users", timeoutMs: 100, fetchFn: stub(404).fetchFn });
    expect(await missing.getConnection(CONNECTION.id)).toBeNull();
  });

  test("getAgentSecret returns the model and key, or null on 404", async () => {
    const found = stub(200, { userId: LOREN_ID, model: "gpt-5", apiKey: "sk-test" });
    const client = createHttpUsersClient({ baseUrl: "http://users", timeoutMs: 100, fetchFn: found.fetchFn });
    expect(await client.getAgentSecret(LOREN_ID)).toEqual({ model: "gpt-5", apiKey: "sk-test" });
    expect(found.urls).toEqual([`http://users/users/agent-settings/${LOREN_ID}/secret`]);
    const missing = createHttpUsersClient({ baseUrl: "http://users", timeoutMs: 100, fetchFn: stub(404).fetchFn });
    expect(await missing.getAgentSecret(LOREN_ID)).toBeNull();
  });

  test("35. an unreadable saved key (409) becomes agent_not_configured", async () => {
    const client = createHttpUsersClient({ baseUrl: "http://users", timeoutMs: 100, fetchFn: stub(409).fetchFn });
    const error = await httpError(client.getAgentSecret(LOREN_ID));
    expect(error.status).toBe(409);
    expect(error.code).toBe("agent_not_configured");
  });

  test("18. an unreachable service or a bad body is a 502 that never echoes the body", async () => {
    const down = createHttpUsersClient({ baseUrl: "http://users", timeoutMs: 100, fetchFn: offline });
    expect((await httpError(down.getConnection(CONNECTION.id))).code).toBe("users_service_unavailable");
    const odd = createHttpUsersClient({
      baseUrl: "http://users",
      timeoutMs: 100,
      fetchFn: stub(500, { apiKey: "sk-leak" }).fetchFn,
    });
    const error = await httpError(odd.getAgentSecret(LOREN_ID));
    expect(error.code).toBe("users_service_unavailable");
    expect(error.message).not.toContain("sk-leak");
  });

  test("ping is true on 200 and false when unreachable", async () => {
    expect(await createHttpUsersClient({ baseUrl: "http://u", timeoutMs: 100, fetchFn: stub(200).fetchFn }).ping()).toBe(true);
    expect(await createHttpUsersClient({ baseUrl: "http://u", timeoutMs: 100, fetchFn: offline }).ping()).toBe(false);
  });
});

describe("warehouse client", () => {
  test("describe returns the description", async () => {
    const found = stub(200, DESCRIPTION);
    const client = createHttpWarehouseClient({ baseUrl: "http://wh", timeoutMs: 100, fetchFn: found.fetchFn });
    expect(await client.describe(CONNECTION.id)).toEqual(DESCRIPTION);
    expect(found.urls).toEqual([`http://wh/warehouse/description/${CONNECTION.id}`]);
  });

  test("24. a failed describe throws with the warehouse service's message", async () => {
    const client = createHttpWarehouseClient({
      baseUrl: "http://wh",
      timeoutMs: 100,
      fetchFn: stub(502, { error: { code: "warehouse_unavailable", message: "Warehouse unavailable: connection refused" } }).fetchFn,
    });
    expect((await httpError(client.describe(CONNECTION.id))).message).toContain("connection refused");
    const down = createHttpWarehouseClient({ baseUrl: "http://wh", timeoutMs: 100, fetchFn: offline });
    expect((await httpError(down.describe(CONNECTION.id))).message).toContain("no response");
  });

  test("ping is false when unreachable", async () => {
    expect(await createHttpWarehouseClient({ baseUrl: "http://w", timeoutMs: 100, fetchFn: offline }).ping()).toBe(false);
  });
});

/** Tests for the HTTP users client (fetch stubbed). */
import { describe, expect, test } from "bun:test";
import { HttpError } from "../../../src/http.ts";
import { createHttpUsersClient } from "../../../src/clients/users-client.ts";
import { DEMO_CONNECTION, LOREN_ID } from "../../helpers/fakes.ts";

/** A stubbed fetch that answers with a fixed status and body, recording URLs. */
function stub(status: number, body: unknown): { urls: string[]; fetchFn: (input: string) => Promise<Response> } {
  const urls: string[] = [];
  return {
    urls,
    fetchFn: (input) => {
      urls.push(input);
      return Promise.resolve(new Response(body === undefined ? "" : JSON.stringify(body), { status }));
    },
  };
}

/**
 * Awaits a promise expected to reject with an HttpError and returns it.
 * @param promise - The call.
 */
async function rejection(promise: Promise<unknown>): Promise<HttpError> {
  try {
    await promise;
  } catch (error) {
    if (error instanceof HttpError) return error;
    throw error;
  }
  throw new Error("Expected a rejection");
}

const BASE = "http://users.test";

describe("createHttpUsersClient", () => {
  test("listConnections calls /users/connections/{userId} and returns the list", async () => {
    const { urls, fetchFn } = stub(200, { connections: [DEMO_CONNECTION] });
    const client = createHttpUsersClient({ baseUrl: BASE, timeoutMs: 1000, fetchFn });
    expect(await client.listConnections(LOREN_ID)).toEqual([DEMO_CONNECTION]);
    expect(urls).toEqual([`${BASE}/users/connections/${LOREN_ID}`]);
  });

  test("getConnection calls /users/connection/{id} and returns it", async () => {
    const { urls, fetchFn } = stub(200, DEMO_CONNECTION);
    const client = createHttpUsersClient({ baseUrl: BASE, timeoutMs: 1000, fetchFn });
    expect(await client.getConnection(DEMO_CONNECTION.id)).toEqual(DEMO_CONNECTION);
    expect(urls).toEqual([`${BASE}/users/connection/${DEMO_CONNECTION.id}`]);
  });

  test("a 404 maps to null", async () => {
    const client = createHttpUsersClient({ baseUrl: BASE, timeoutMs: 1000, fetchFn: stub(404, {}).fetchFn });
    expect(await client.listConnections(LOREN_ID)).toBeNull();
    expect(await client.getConnection(DEMO_CONNECTION.id)).toBeNull();
  });

  test.each([
    ["a 500", 500, { error: {} }],
    ["a malformed body", 200, { connections: [{ id: 1 }] }],
    ["an unknown environment", 200, { connections: [{ ...DEMO_CONNECTION, environment: "staging" }] }],
  ])("%s throws 502 users_service_unavailable", async (_label, status, body) => {
    const client = createHttpUsersClient({ baseUrl: BASE, timeoutMs: 1000, fetchFn: stub(status, body).fetchFn });
    const error = await rejection(client.listConnections(LOREN_ID));
    expect(error.status).toBe(502);
    expect(error.code).toBe("users_service_unavailable");
  });

  test("a network failure throws 502", async () => {
    const client = createHttpUsersClient({
      baseUrl: BASE,
      timeoutMs: 1000,
      fetchFn: () => Promise.reject(new TypeError("fetch failed")),
    });
    expect((await rejection(client.getConnection(DEMO_CONNECTION.id))).code).toBe("users_service_unavailable");
  });

  test("ping is true on 200 and false on 503 or a network failure, never rejecting", async () => {
    const up = createHttpUsersClient({ baseUrl: BASE, timeoutMs: 1000, fetchFn: stub(200, { status: "ok" }).fetchFn });
    const down = createHttpUsersClient({ baseUrl: BASE, timeoutMs: 1000, fetchFn: stub(503, {}).fetchFn });
    const gone = createHttpUsersClient({
      baseUrl: BASE,
      timeoutMs: 1000,
      fetchFn: () => Promise.reject(new TypeError("fetch failed")),
    });
    expect(await up.ping()).toBe(true);
    expect(await down.ping()).toBe(false);
    expect(await gone.ping()).toBe(false);
  });
});

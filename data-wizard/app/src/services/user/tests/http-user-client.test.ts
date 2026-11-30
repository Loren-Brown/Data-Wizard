/** Tests for the HTTP users service client (plan cases 22–25). */
import { describe, expect, test } from "bun:test";
import { createHttpUserClient, UserServiceError } from "../http-user-client.ts";

const BASE = "http://users.test:4001";
const LOREN = {
  userId: "00000000-0000-4000-8000-000000000001",
  firstName: "Loren",
  lastName: "Brown",
  email: "loren.brown@data-wizard.demo",
};
const CONNECTION = {
  id: "00000000-0000-4000-8000-0000000000c1",
  userId: LOREN.userId,
  name: "Demo Warehouse",
  environment: "demo" as const,
  address: "postgresql://admin@127.0.0.1:5432/demo-warehouse",
};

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
  const fetchStub = (input: string | URL | Request, init?: RequestInit): Promise<Response> => {
    const raw = typeof init?.body === "string" ? init.body : undefined;
    sent.push({
      method: init?.method ?? "GET",
      url: input instanceof Request ? input.url : input.toString(),
      body: raw === undefined ? undefined : (JSON.parse(raw) as unknown),
    });
    const text = body === undefined ? null : JSON.stringify(body);
    return Promise.resolve(new Response(text, { status, headers: { "Content-Type": "application/json" } }));
  };
  return { client: createHttpUserClient(BASE, fetchStub), sent };
}

/** A client whose fetch always fails like a network error. */
function clientOffline() {
  const fetchStub = (): Promise<Response> => Promise.reject(new TypeError("Failed to fetch"));
  return createHttpUserClient(BASE, fetchStub);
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

describe("HTTP user client: requests", () => {
  test("22. each method calls the right method and URL with a JSON body where needed", async () => {
    const cases: [string, (c: ReturnType<typeof createHttpUserClient>) => Promise<unknown>, string, string, unknown][] = [
      ["checkHealth", (c) => c.checkHealth(), "GET", "/users/health", undefined],
      ["getPreferences", (c) => c.getPreferences(LOREN.userId), "GET", `/users/app-preferences/${LOREN.userId}`, undefined],
      ["updatePreferences", (c) => c.updatePreferences(LOREN.userId, { devMode: true }), "POST", `/users/app-preferences/${LOREN.userId}`, { devMode: true }],
      ["listConnections", (c) => c.listConnections(LOREN.userId), "GET", `/users/connections/${LOREN.userId}`, undefined],
      ["getConnection", (c) => c.getConnection(CONNECTION.id), "GET", `/users/connection/${CONNECTION.id}`, undefined],
      ["createConnection", (c) => c.createConnection({ userId: LOREN.userId, name: "n", environment: "test", address: "a" }), "POST", "/users/connection", { userId: LOREN.userId, name: "n", environment: "test", address: "a" }],
      ["updateConnection", (c) => c.updateConnection(CONNECTION.id, { name: "n", environment: "test", address: "a" }), "PUT", `/users/connection/${CONNECTION.id}`, { name: "n", environment: "test", address: "a" }],
      ["deleteConnection", (c) => c.deleteConnection(CONNECTION.id), "DELETE", `/users/connection/${CONNECTION.id}`, undefined],
    ];
    for (const [label, call, method, path, body] of cases) {
      const { client, sent } = clientReturning(200, { connections: [], status: "ok", database: "ok" });
      await call(client).catch(() => undefined);
      expect(sent, label).toEqual([{ method, url: `${BASE}${path}`, body }]);
    }
  });

  test("22. findByEmail encodes the email in the path", async () => {
    const { client, sent } = clientReturning(200, LOREN);
    await client.findByEmail("sam+test@data-wizard.demo");
    expect(sent[0]?.url).toBe(`${BASE}/users/user/sam%2Btest%40data-wizard.demo`);
  });

  test("22. a trailing slash on the base URL is ignored", async () => {
    const sent: string[] = [];
    const client = createHttpUserClient(`${BASE}/`, (input) => {
      sent.push(input);
      return Promise.resolve(new Response(JSON.stringify(LOREN), { status: 200 }));
    });
    await client.findByEmail(LOREN.email);
    expect(sent[0]).toStartWith(`${BASE}/users/user/`);
  });
});

describe("HTTP user client: errors", () => {
  test("23. findByEmail returns null on 404", async () => {
    const { client } = clientReturning(404, { error: { code: "not_found", message: "User not found" } });
    expect(await client.findByEmail("nobody@data-wizard.demo")).toBeNull();
  });

  test("23. other error statuses throw UserServiceError with the status and code", async () => {
    const { client } = clientReturning(400, {
      error: { code: "validation_failed", message: "environment must be one of …", field: "environment" },
    });
    const error = await rejection(
      client.createConnection({ userId: LOREN.userId, name: "n", environment: "demo", address: "a" }),
    );
    expect(error).toBeInstanceOf(UserServiceError);
    expect(error).toMatchObject({ status: 400, code: "validation_failed", field: "environment" });
  });

  test("23. a 404 from getPreferences throws (the user must exist)", async () => {
    const { client } = clientReturning(404, { error: { code: "not_found", message: "User not found" } });
    expect(await rejection(client.getPreferences(LOREN.userId))).toMatchObject({ status: 404 });
  });

  test("23. a network failure throws UserServiceError with status 0", async () => {
    const error = await rejection(clientOffline().findByEmail(LOREN.email));
    expect(error).toBeInstanceOf(UserServiceError);
    expect(error).toMatchObject({ status: 0, code: "network_error" });
  });

  test("23. 404 on getConnection, updateConnection, and deleteConnection means not found", async () => {
    const { client } = clientReturning(404, { error: { code: "not_found", message: "Connection not found" } });
    expect(await client.getConnection(CONNECTION.id)).toBeNull();
    expect(await client.updateConnection(CONNECTION.id, { name: "n", environment: "demo", address: "a" })).toBeNull();
    expect(await client.deleteConnection(CONNECTION.id)).toBe(false);
  });
});

describe("HTTP user client: health", () => {
  test("24. returns ok on 200", async () => {
    const { client } = clientReturning(200, { status: "ok", database: "ok" });
    expect(await client.checkHealth()).toEqual({ status: "ok", database: "ok" });
  });

  test("24. returns unavailable on 503", async () => {
    const { client } = clientReturning(503, { status: "unavailable", database: "unreachable" });
    expect(await client.checkHealth()).toEqual({ status: "unavailable", database: "unreachable" });
  });

  test("24. returns unavailable, and does not throw, when the service is unreachable", async () => {
    expect(await clientOffline().checkHealth()).toEqual({ status: "unavailable", database: "unknown" });
  });

  test("24. an unexpected status or body is reported as unavailable", async () => {
    const { client } = clientReturning(500, { error: { code: "internal_error", message: "x" } });
    expect(await client.checkHealth()).toEqual({ status: "unavailable", database: "unknown" });
  });
});

describe("HTTP user client: responses", () => {
  test("25. findByEmail returns the user, including userId", async () => {
    const { client } = clientReturning(200, LOREN);
    expect(await client.findByEmail(LOREN.email)).toEqual(LOREN);
  });

  test("25. listConnections unwraps {connections}", async () => {
    const { client } = clientReturning(200, { connections: [CONNECTION] });
    expect(await client.listConnections(LOREN.userId)).toEqual([CONNECTION]);
  });

  test("25. deleteConnection returns true on 204", async () => {
    const { client } = clientReturning(204);
    expect(await client.deleteConnection(CONNECTION.id)).toBe(true);
  });

  test("25. preferences and connections pass through unchanged", async () => {
    const preferences = { userId: LOREN.userId, darkMode: true, devMode: false };
    expect(await clientReturning(200, preferences).client.getPreferences(LOREN.userId)).toEqual(preferences);
    expect(await clientReturning(201, CONNECTION).client.createConnection(CONNECTION)).toEqual(CONNECTION);
  });
});

describe("HTTP user client: agent settings", () => {
  const SETTINGS = {
    userId: LOREN.userId,
    model: "gpt-5",
    hasApiKey: true,
    apiKeyHint: "abcd",
    updatedAt: "2026-11-29T22:00:00.000Z",
  };

  test("11. getAgentSettings and saveAgentSettings call the right URL and return the settings", async () => {
    const get = clientReturning(200, SETTINGS);
    expect(await get.client.getAgentSettings(LOREN.userId)).toEqual(SETTINGS);
    expect(get.sent).toEqual([{ method: "GET", url: `${BASE}/users/agent-settings/${LOREN.userId}`, body: undefined }]);

    const put = clientReturning(200, SETTINGS);
    expect(await put.client.saveAgentSettings(LOREN.userId, { model: "gpt-5", apiKey: "sk-new" })).toEqual(SETTINGS);
    expect(put.sent).toEqual([
      { method: "PUT", url: `${BASE}/users/agent-settings/${LOREN.userId}`, body: { model: "gpt-5", apiKey: "sk-new" } },
    ]);
  });

  test.each([
    ["left out", undefined],
    ["blank", "   "],
  ])("11. an apiKey that is %s is not sent", async (_label, apiKey) => {
    const { client, sent } = clientReturning(200, SETTINGS);
    await client.saveAgentSettings(LOREN.userId, apiKey === undefined ? { model: "gpt-5" } : { model: "gpt-5", apiKey });
    expect(sent[0]?.body).toEqual({ model: "gpt-5" });
  });

  test("11. removeAgentApiKey sends DELETE …/api-key and resolves on 204", async () => {
    const { client, sent } = clientReturning(204);
    await client.removeAgentApiKey(LOREN.userId);
    expect(sent).toEqual([{ method: "DELETE", url: `${BASE}/users/agent-settings/${LOREN.userId}/api-key`, body: undefined }]);
  });

  test("11. a failed save throws UserServiceError with the status and field message", async () => {
    const { client } = clientReturning(400, {
      error: { code: "validation_failed", message: "apiKey is required when no key is saved", field: "apiKey" },
    });
    const error = await rejection(client.saveAgentSettings(LOREN.userId, { model: "gpt-5" }));
    expect(error).toBeInstanceOf(UserServiceError);
    expect((error as UserServiceError).status).toBe(400);
  });
});

/** Tests for the REST session endpoints and health (agent plan cases 18–20, 39). */
import { afterEach, beforeEach, describe, expect, test } from "bun:test";
import { call, createSession, isType, openChat, startHarness, type Harness } from "../helpers/harness.ts";
import { CONNECTION, LOREN_ID, MYSQL_CONNECTION } from "../helpers/fakes.ts";

let harness: Harness;

beforeEach(() => {
  harness = startHarness();
});

afterEach(async () => {
  await harness.stop();
});

/**
 * Reads `error.code` from an error body.
 * @param body - Parsed body.
 */
const errorCode = (body: unknown): string | undefined => (body as { error?: { code?: string } } | null)?.error?.code;

describe("POST /agent/session", () => {
  test("18. creates a session with the saved model", async () => {
    const result = await call(harness, "POST", "/agent/session", { warehouseConnectionId: CONNECTION.id });
    expect(result.status).toBe(201);
    const body = result.body as { sessionId: string; warehouseConnectionId: string; model: string; createdAt: string };
    expect(body.sessionId).toMatch(/^[0-9a-f-]{36}$/);
    expect(body).toMatchObject({
      warehouseConnectionId: CONNECTION.id,
      persona: "gandolf",
      model: "gpt-5",
      createdAt: "2026-11-29T22:00:00.000Z",
    });
    expect(harness.app.store.get(body.sessionId)).toBeDefined();
  });

  test.each([
    ["a bad UUID", { warehouseConnectionId: "abc" }, 400, "validation_failed"],
    ["an unknown connection", { warehouseConnectionId: "00000000-0000-4000-8000-0000000000ff" }, 404, "not_found"],
    ["a non-Postgres connection", { warehouseConnectionId: MYSQL_CONNECTION.id }, 422, "warehouse_not_supported"],
  ])("18. %s is rejected", async (_label, body, status, code) => {
    const result = await call(harness, "POST", "/agent/session", body);
    expect(result.status).toBe(status);
    expect(errorCode(result.body)).toBe(code);
  });

  test("18. a user with no saved key gets 409 agent_not_configured", async () => {
    harness.users.secrets.delete(LOREN_ID);
    const result = await call(harness, "POST", "/agent/session", { warehouseConnectionId: CONNECTION.id });
    expect(result.status).toBe(409);
    expect(errorCode(result.body)).toBe("agent_not_configured");
  });

  test("18. the users service being down gives 502", async () => {
    harness.users.down = true;
    const result = await call(harness, "POST", "/agent/session", { warehouseConnectionId: CONNECTION.id });
    expect(result.status).toBe(502);
    expect(errorCode(result.body)).toBe("users_service_unavailable");
  });

  test("5. no response ever contains the key or the warehouse address", async () => {
    const created = await call(harness, "POST", "/agent/session", { warehouseConnectionId: CONNECTION.id });
    const id = (created.body as { sessionId: string }).sessionId;
    const history = await call(harness, "GET", `/agent/session/${id}/messages`);
    for (const text of [created.text, history.text]) {
      expect(text).not.toContain("sk-loren");
      expect(text).not.toContain("postgresql://");
    }
  });
});

describe("GET and DELETE /agent/session/{sessionId}", () => {
  test("19. an unknown session is 404, a bad id is 400", async () => {
    const unknown = "00000000-0000-4000-8000-0000000000aa";
    expect((await call(harness, "GET", `/agent/session/${unknown}/messages`)).status).toBe(404);
    expect((await call(harness, "DELETE", `/agent/session/${unknown}`)).status).toBe(404);
    expect((await call(harness, "GET", "/agent/session/nope/messages")).status).toBe(400);
  });

  test("19. a new session has empty history", async () => {
    const id = await createSession(harness, CONNECTION.id);
    expect((await call(harness, "GET", `/agent/session/${id}/messages`)).body).toEqual({ messages: [] });
  });

  test("19. DELETE ends the session and closes its socket", async () => {
    const id = await createSession(harness, CONNECTION.id);
    const chat = await openChat(harness, id);
    await chat.waitFor(isType("ready"));
    const deleted = await call(harness, "DELETE", `/agent/session/${id}`);
    expect(deleted.status).toBe(204);
    expect((await chat.closed).code).toBe(4001);
    expect(harness.app.store.get(id)).toBeUndefined();
    expect((await call(harness, "GET", `/agent/session/${id}/messages`)).status).toBe(404);
  });

  test("20. an idle session expires and its socket is closed", async () => {
    const id = await createSession(harness, CONNECTION.id);
    const chat = await openChat(harness, id);
    await chat.waitFor(isType("ready"));
    harness.clock.advanceMinutes(61);
    await harness.app.removeExpiredSessions();
    expect(harness.app.store.get(id)).toBeUndefined();
    expect((await chat.closed).code).toBe(4001);
  });
});

describe("routing and health", () => {
  test("39. health is ok when both services answer, 503 when one is down", async () => {
    expect((await call(harness, "GET", "/agent/health")).body).toEqual({
      status: "ok",
      usersService: "ok",
      warehouseService: "ok",
    });
    harness.warehouse.down = true;
    const down = await call(harness, "GET", "/agent/health");
    expect(down.status).toBe(503);
    expect(down.body).toEqual({ status: "unavailable", usersService: "ok", warehouseService: "unreachable" });
    expect(harness.providerKeys).toEqual([]);
  });

  test("unknown paths are 404, wrong methods 405, and OPTIONS 204 with CORS", async () => {
    expect((await call(harness, "GET", "/agent/nope")).status).toBe(404);
    expect((await call(harness, "PUT", "/agent/session")).status).toBe(405);
    const preflight = await fetch(`${harness.baseUrl}/agent/session`, { method: "OPTIONS" });
    expect(preflight.status).toBe(204);
    expect(preflight.headers.get("Access-Control-Allow-Methods")).toContain("DELETE");
  });
});

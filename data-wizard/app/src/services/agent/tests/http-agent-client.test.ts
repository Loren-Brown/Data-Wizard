/** Tests for the HTTP agent service client (health only). */
import { describe, expect, test } from "bun:test";
import { createHttpAgentClient } from "../http-agent-client.ts";
import type { AgentServiceHealth } from "../types.ts";

const BASE = "http://agent.test:4003";

/**
 * Builds a client whose fetch returns a canned response and records URLs.
 * @param status - Status to respond with.
 * @param body - JSON body (`undefined` for none).
 */
function clientReturning(status: number, body?: unknown) {
  const urls: string[] = [];
  const client = createHttpAgentClient(`${BASE}/`, (input) => {
    urls.push(input);
    const text = body === undefined ? null : JSON.stringify(body);
    return Promise.resolve(new Response(text, { status, headers: { "Content-Type": "application/json" } }));
  });
  return { client, urls };
}

describe("HTTP agent client: health", () => {
  test("calls GET /agent/health, ignoring a trailing slash on the base URL", async () => {
    const { client, urls } = clientReturning(200, { status: "ok", usersService: "ok", warehouseService: "ok" });
    await client.checkHealth();
    expect(urls).toEqual([`${BASE}/agent/health`]);
  });

  test("returns the service's result on 200 and 503", async () => {
    expect(
      await clientReturning(200, { status: "ok", usersService: "ok", warehouseService: "ok" }).client.checkHealth(),
    ).toEqual({ status: "ok", usersService: "ok", warehouseService: "ok" });
    expect(
      await clientReturning(503, { status: "unavailable", usersService: "ok", warehouseService: "unreachable" }).client.checkHealth(),
    ).toEqual({ status: "unavailable", usersService: "ok", warehouseService: "unreachable" });
  });

  test("never rejects: offline or unexpected replies are unavailable with unknown dependencies", async () => {
    const offline = createHttpAgentClient(BASE, () => Promise.reject(new TypeError("Failed to fetch")));
    const unknown: AgentServiceHealth = { status: "unavailable", usersService: "unknown", warehouseService: "unknown" };
    expect(await offline.checkHealth()).toEqual(unknown);
    expect(await clientReturning(500, { nope: true }).client.checkHealth()).toEqual(unknown);
    expect(await clientReturning(200, { status: "ok" }).client.checkHealth()).toEqual(unknown);
  });
});

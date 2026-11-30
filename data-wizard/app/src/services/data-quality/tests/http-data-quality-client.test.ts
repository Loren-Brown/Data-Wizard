/** Tests for the HTTP data quality client (data quality plan case 31). */
import { describe, expect, test } from "bun:test";
import { DataQualityServiceError } from "../errors.ts";
import { createHttpDataQualityClient } from "../http-data-quality-client.ts";
import type { DataQualityServiceHealth } from "../types.ts";

const BASE = "http://dq.test:4004";
const TARGET = { warehouseConnectionId: "00000000-0000-4000-8000-0000000000c1", schema: "Mixed Case", table: "t&x" };

/**
 * A client whose fetch returns a canned reply and records requests.
 * @param status - Status to answer.
 * @param body - JSON body.
 */
function clientReturning(status: number, body?: unknown) {
  const sent: { method: string; url: string; body: unknown }[] = [];
  const client = createHttpDataQualityClient(`${BASE}/`, (input, init) => {
    const raw = typeof init?.body === "string" ? init.body : undefined;
    sent.push({ method: init?.method ?? "GET", url: input, body: raw === undefined ? undefined : (JSON.parse(raw) as unknown) });
    return Promise.resolve(new Response(body === undefined ? null : JSON.stringify(body), { status }));
  });
  return { client, sent };
}

describe("HTTP data quality client", () => {
  test("31. evaluateTable and evaluateColumn POST the target to the right paths", async () => {
    const table = clientReturning(200, { ...TARGET, evaluatedAt: "t", columns: [] });
    await table.client.evaluateTable(TARGET);
    expect(table.sent).toEqual([{ method: "POST", url: `${BASE}/data-quality/evaluate/table`, body: TARGET }]);

    const column = clientReturning(200, { ...TARGET, evaluatedAt: "t", columns: [] });
    await column.client.evaluateColumn({ ...TARGET, column: "email" });
    expect(column.sent[0]).toEqual({ method: "POST", url: `${BASE}/data-quality/evaluate/column`, body: { ...TARGET, column: "email" } });
  });

  test("31. getResults GETs the results path with encoded schema and table, and unwraps columns", async () => {
    const { client, sent } = clientReturning(200, { columns: [{ column: "a", status: 0, issues: [], evaluatedAt: "t" }] });
    expect(await client.getResults(TARGET)).toEqual([{ column: "a", status: 0, issues: [], evaluatedAt: "t" }]);
    expect(sent[0]?.url).toBe(`${BASE}/data-quality/results/${TARGET.warehouseConnectionId}?schema=Mixed+Case&table=t%26x`);
  });

  test("31. errors become DataQualityServiceError with the service's code and message", async () => {
    const { client } = clientReturning(409, { error: { code: "agent_not_configured", message: "Save an API key first" } });
    let caught: unknown;
    try {
      await client.evaluateTable(TARGET);
    } catch (error) {
      caught = error;
    }
    expect(caught).toBeInstanceOf(DataQualityServiceError);
    expect(caught).toMatchObject({ status: 409, code: "agent_not_configured", message: "Save an API key first" });
  });

  test("31. a network failure is status 0 network_error", async () => {
    const client = createHttpDataQualityClient(BASE, () => Promise.reject(new TypeError("Failed to fetch")));
    let caught: unknown;
    try {
      await client.getResults(TARGET);
    } catch (error) {
      caught = error;
    }
    expect(caught).toMatchObject({ status: 0, code: "network_error" });
  });

  test("31. checkHealth reads 200 and 503 bodies and never rejects", async () => {
    const healthy: DataQualityServiceHealth = { status: "ok", database: "ok", usersService: "ok", warehouseService: "ok", agentService: "ok" };
    expect(await clientReturning(200, healthy).client.checkHealth()).toEqual(healthy);
    const down: DataQualityServiceHealth = { ...healthy, status: "unavailable", agentService: "unreachable" };
    expect(await clientReturning(503, down).client.checkHealth()).toEqual(down);
    const unknown: DataQualityServiceHealth = { status: "unavailable", database: "unknown", usersService: "unknown", warehouseService: "unknown", agentService: "unknown" };
    expect(await clientReturning(500, {}).client.checkHealth()).toEqual(unknown);
    expect(await createHttpDataQualityClient(BASE, () => Promise.reject(new Error("x"))).checkHealth()).toEqual(unknown);
  });
});

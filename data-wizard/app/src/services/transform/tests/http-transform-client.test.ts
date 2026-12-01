/** Tests for the HTTP transform client (transform service plan). */
import { describe, expect, test } from "bun:test";
import { TransformServiceError } from "../errors.ts";
import { createHttpTransformClient } from "../http-transform-client.ts";
import type { ChangeSet, TransformServiceHealth } from "../types.ts";

const BASE = "http://tf.test:4005";
const ID = "00000000-0000-4000-8000-0000000000c1";
const CHANGE_SET: ChangeSet = {
  changeSetId: "00000000-0000-4000-8000-0000000000e1",
  warehouseConnectionId: ID,
  target: { schema: "movie", table: "movies", column: null },
  issueIds: ["x"],
  summary: "Titles are trimmed.",
  status: "draft",
  tables: [],
  createdAt: "t",
  appliedAt: null,
  rolledBackAt: null,
};

/**
 * A client whose fetch returns a canned reply and records requests.
 * @param status - Status to answer.
 * @param body - JSON body, or a string sent as is.
 * @param headers - Response headers.
 */
function clientReturning(status: number, body?: unknown, headers: Record<string, string> = {}) {
  const sent: { method: string; url: string; body: unknown }[] = [];
  const client = createHttpTransformClient(`${BASE}/`, (input, init) => {
    const raw = typeof init?.body === "string" ? init.body : undefined;
    sent.push({ method: init?.method ?? "GET", url: input, body: raw === undefined ? undefined : (JSON.parse(raw) as unknown) });
    const text = body === undefined ? null : typeof body === "string" ? body : JSON.stringify(body);
    return Promise.resolve(new Response(text, { status, headers }));
  });
  return { client, sent };
}

/**
 * Returns the error a promise rejects with.
 * @param promise - The call.
 */
async function rejection(promise: Promise<unknown>): Promise<TransformServiceError> {
  try {
    await promise;
  } catch (error) {
    if (error instanceof TransformServiceError) return error;
    throw error;
  }
  throw new Error("Expected a rejection");
}

describe("HTTP transform client", () => {
  test("fix POSTs the target; changes, approve, rollback, and reset use the connection's paths", async () => {
    const fix = clientReturning(201, CHANGE_SET);
    expect(await fix.client.fix({ warehouseConnectionId: ID, schema: "movie", table: "movies" })).toEqual(CHANGE_SET);
    expect(fix.sent).toEqual([{ method: "POST", url: `${BASE}/transform/fix`, body: { warehouseConnectionId: ID, schema: "movie", table: "movies" } }]);

    const changes = clientReturning(200, { draft: CHANGE_SET, applied: [] });
    expect((await changes.client.getChanges(ID)).draft).toEqual(CHANGE_SET);
    expect(changes.sent[0]).toMatchObject({ method: "GET", url: `${BASE}/transform/changes/${ID}` });

    const approve = clientReturning(200, CHANGE_SET);
    await approve.client.approve(ID);
    expect(approve.sent[0]).toMatchObject({ method: "POST", url: `${BASE}/transform/changes/${ID}/approve` });

    const rollback = clientReturning(200, { rolledBack: CHANGE_SET });
    expect(await rollback.client.rollback(ID)).toEqual(CHANGE_SET);
    expect(rollback.sent[0]).toMatchObject({ method: "POST", url: `${BASE}/transform/changes/${ID}/rollback` });

    const reset = clientReturning(204);
    await reset.client.reset(ID);
    expect(reset.sent[0]).toMatchObject({ method: "DELETE", url: `${BASE}/transform/changes/${ID}` });
  });

  test("export reads the file name from Content-Disposition and returns the bytes", async () => {
    const { client, sent } = clientReturning(200, "-- views", { "Content-Disposition": 'attachment; filename="data-wizard-transforms-2026-11-30.sql"' });
    const file = await client.exportTransforms(ID, "sql");
    expect(file.fileName).toBe("data-wizard-transforms-2026-11-30.sql");
    expect(await file.content.text()).toBe("-- views");
    expect(sent[0]?.url).toBe(`${BASE}/transform/export/${ID}?format=sql`);
  });

  test("errors keep the service's code and message; no response is network_error", async () => {
    const error = await rejection(clientReturning(409, { error: { code: "draft_pending", message: "Approve or roll back first" } }).client.fix({ warehouseConnectionId: ID, schema: "s", table: "t" }));
    expect([error.status, error.code, error.message]).toEqual([409, "draft_pending", "Approve or roll back first"]);
    const down = createHttpTransformClient(BASE, () => Promise.reject(new Error("refused")));
    expect((await rejection(down.getChanges(ID))).code).toBe("network_error");
  });

  test("health: reads the dependencies, or reports unavailable", async () => {
    const health: TransformServiceHealth = {
      status: "ok",
      database: "ok",
      usersService: "ok",
      warehouseService: "ok",
      dataQualityService: "ok",
      agentService: "ok",
    };
    expect(await clientReturning(200, health).client.checkHealth()).toEqual(health);
    expect((await clientReturning(500, {}).client.checkHealth()).status).toBe("unavailable");
    expect((await createHttpTransformClient(BASE, () => Promise.reject(new Error("x"))).checkHealth()).dataQualityService).toBe("unknown");
  });
});

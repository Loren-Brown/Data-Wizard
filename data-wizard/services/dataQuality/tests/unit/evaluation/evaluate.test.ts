/** Tests for evaluations end to end through the agent conversation (data quality plan cases 8–15). */
import { afterEach, beforeEach, describe, expect, test } from "bun:test";
import type { EvaluationResult } from "../../../src/types.ts";
import { replyFor } from "../../helpers/fake-agent.ts";
import { CONNECTION, MYSQL_CONNECTION, OWNER_ID } from "../../helpers/fakes.ts";
import { createTestService, errorCode, type TestService } from "../../helpers/http-helpers.ts";

let service: TestService;

beforeEach(() => {
  service = createTestService();
});

afterEach(async () => {
  await service.stop();
});

const TABLE = { warehouseConnectionId: CONNECTION.id, schema: "employee", table: "messy" };
const ALL_CLEAN = replyFor({ status: [], email: [], remote_work: [] });

/** Waits briefly for the session clean-up (it runs after the response). */
const settle = (): Promise<void> => new Promise((resolve) => setTimeout(resolve, 30));

describe("the agent conversation", () => {
  test("8. a valid first reply: one message, an inspector session, deleted afterwards", async () => {
    service.agent.script.push({ kind: "reply", text: ALL_CLEAN });
    const result = await service.call("POST", "/data-quality/evaluate/table", TABLE);
    expect(result.status).toBe(200);
    await settle();
    expect(service.agent.messages).toHaveLength(1);
    expect(service.agent.sessionsCreated).toEqual([
      {
        id: expect.any(String) as string,
        warehouseConnectionId: CONNECTION.id,
        persona: "inspector",
        outputSchema: expect.objectContaining({ name: "data_quality_reply" }) as unknown,
      },
    ]);
    expect(service.agent.sessionsDeleted).toEqual(service.agent.sessionsCreated.map((s) => s.id));
  });

  test("9. a malformed reply gets a fix-up message quoting the errors; a valid second reply succeeds", async () => {
    service.agent.script.push({ kind: "reply", text: "Here are my thoughts, no JSON." }, { kind: "reply", text: ALL_CLEAN });
    const result = await service.call("POST", "/data-quality/evaluate/table", TABLE);
    expect(result.status).toBe(200);
    expect(service.agent.messages).toHaveLength(2);
    expect(service.agent.messages[1]).toContain("no JSON object");
  });

  test("10. still malformed after the fix attempts: 502 agent_output_invalid, session deleted, nothing saved", async () => {
    service.agent.script.push(
      { kind: "reply", text: "nope" },
      { kind: "reply", text: "{\"columns\": 3}" },
      { kind: "reply", text: replyFor({ status: [] }) },
    );
    const result = await service.call("POST", "/data-quality/evaluate/table", TABLE);
    expect(result.status).toBe(502);
    expect(errorCode(result.body)).toBe("agent_output_invalid");
    expect(service.agent.messages).toHaveLength(3);
    await settle();
    expect(service.agent.sessionsDeleted).toHaveLength(1);
    expect(service.repository.saveCalls).toBe(0);
  });

  test("11. no reply in time: 504, cancel sent, session deleted, nothing saved", async () => {
    await service.stop();
    service = createTestService({ timeoutMs: 200 });
    service.agent.script.push({ kind: "hang" });
    const started = Date.now();
    const result = await service.call("POST", "/data-quality/evaluate/column", { ...TABLE, column: "email" });
    expect(result.status).toBe(504);
    expect(errorCode(result.body)).toBe("evaluation_timeout");
    expect(Date.now() - started).toBeLessThan(1500);
    await settle();
    expect(service.agent.cancels).toBe(1);
    expect(service.agent.sessionsDeleted).toHaveLength(1);
    expect(service.repository.saveCalls).toBe(0);
  });

  test("12. an agent_not_configured frame is 409; invalid_api_key is 502 with the agent's message", async () => {
    service.agent.script.push({ kind: "error", error: "agent_not_configured", message: "Save an API key first." });
    const unconfigured = await service.call("POST", "/data-quality/evaluate/table", TABLE);
    expect(unconfigured.status).toBe(409);
    expect(errorCode(unconfigured.body)).toBe("agent_not_configured");

    service.agent.script.push({ kind: "error", error: "invalid_api_key", message: "The model provider rejected your API key." });
    const badKey = await service.call("POST", "/data-quality/evaluate/table", TABLE);
    expect(badKey.status).toBe(502);
    expect((badKey.body as { error: { message: string } }).error.message).toContain("rejected your API key");
  });

  test("12. a session the agent service refuses (no saved key) is 409 before any message", async () => {
    service.agent.createStatus = 409;
    const result = await service.call("POST", "/data-quality/evaluate/table", TABLE);
    expect(result.status).toBe(409);
    expect(service.agent.messages).toHaveLength(0);
  });

  test("a socket the agent closes mid-answer is a 502, and the session is still deleted", async () => {
    service.agent.script.push({ kind: "close" });
    const result = await service.call("POST", "/data-quality/evaluate/table", TABLE);
    expect(result.status).toBe(502);
    await settle();
    expect(service.agent.sessionsDeleted).toHaveLength(1);
  });
});

describe("evaluate endpoints", () => {
  test("13. evaluate/column returns and saves one column; results then returns it", async () => {
    service.agent.script.push({
      kind: "reply",
      text: replyFor({ remote_work: [{ issueId: "boolean_as_text", attributes: { values: ["TRUE", "FALSE"] } }] }),
    });
    const result = await service.call("POST", "/data-quality/evaluate/column", { ...TABLE, column: "remote_work" });
    expect(result.status).toBe(200);
    const body = result.body as EvaluationResult;
    expect(body).toMatchObject({ warehouseConnectionId: CONNECTION.id, schema: "employee", table: "messy", evaluatedAt: "2026-11-30T08:00:00.000Z" });
    expect(body.columns).toHaveLength(1);
    expect(body.columns[0]).toMatchObject({ column: "remote_work", status: 1 });
    expect(body.columns[0]?.issues[0]).toMatchObject({ issueId: "boolean_as_text", name: "Boolean stored as text", weight: 1, status: "active", attributes: { values: ["TRUE", "FALSE"] } });
    expect(service.agent.messages[0]).toContain('Check only these columns: "remote_work"');
    expect(service.agent.sessionsCreated[0]?.outputSchema).toMatchObject({ name: "data_quality_reply" });

    const stored = await service.call("GET", `/data-quality/results/${CONNECTION.id}?schema=employee&table=messy`);
    expect((stored.body as { columns: unknown[] }).columns).toEqual([
      expect.objectContaining({ column: "remote_work", status: 1, evaluatedAt: "2026-11-30T08:00:00.000Z" }),
    ]);
    expect(service.repository.issues[0]?.userId).toBe(OWNER_ID);
  });

  test("14. evaluate/table returns and saves every column, including clean ones (status 0); unknown ids are logged", async () => {
    service.agent.script.push({
      kind: "reply",
      text: replyFor({
        status: [{ issueId: "status_synonymous_values" }, { issueId: "made_up" }],
        email: [],
        remote_work: [{ issueId: "boolean_as_text" }],
      }),
    });
    const result = await service.call("POST", "/data-quality/evaluate/table", TABLE);
    const body = result.body as EvaluationResult;
    expect(body.columns.map((c) => [c.column, c.status])).toEqual([["status", 1.5], ["email", 0], ["remote_work", 1]]);
    expect(service.repository.evaluations.size).toBe(3);
    expect(service.warnings.join(" ")).toContain("made_up");
  });

  test("re-checking a column marks its earlier issues stale", async () => {
    service.agent.script.push(
      { kind: "reply", text: replyFor({ email: [{ issueId: "email_invalid_format" }] }) },
      { kind: "reply", text: replyFor({ email: [] }) },
    );
    await service.call("POST", "/data-quality/evaluate/column", { ...TABLE, column: "email" });
    const second = await service.call("POST", "/data-quality/evaluate/column", { ...TABLE, column: "email" });
    expect((second.body as EvaluationResult).columns[0]?.status).toBe(0);
    expect(service.repository.issues.map((i) => i.status)).toEqual(["stale"]);
  });

  test.each([
    ["a non-UUID connection", { ...TABLE, warehouseConnectionId: "x" }, 400, "validation_failed"],
    ["a missing table", { warehouseConnectionId: CONNECTION.id, schema: "employee" }, 400, "validation_failed"],
    ["an unknown field", { ...TABLE, column: "email" }, 400, "validation_failed"],
    ["an unknown connection", { ...TABLE, warehouseConnectionId: "00000000-0000-4000-8000-0000000000ff" }, 404, "not_found"],
    ["an unknown table", { ...TABLE, table: "nope" }, 404, "not_found"],
    ["a non-Postgres connection", { ...TABLE, warehouseConnectionId: MYSQL_CONNECTION.id }, 422, "warehouse_not_supported"],
  ])("15. evaluate/table with %s is %i", async (_label, body, status, code) => {
    const result = await service.call("POST", "/data-quality/evaluate/table", body);
    expect(result.status).toBe(status);
    expect(errorCode(result.body)).toBe(code);
    expect(service.agent.sessionsCreated).toHaveLength(0);
  });

  test("15. an unknown column is 404; a table over DQ_MAX_COLUMNS is 422 too_many_columns", async () => {
    const column = await service.call("POST", "/data-quality/evaluate/column", { ...TABLE, column: "nope" });
    expect(column.status).toBe(404);
    const wide = await service.call("POST", "/data-quality/evaluate/table", { ...TABLE, table: "wide" });
    expect(wide.status).toBe(422);
    expect(errorCode(wide.body)).toBe("too_many_columns");
  });

  test("15. a second check of the same table while one runs is 409 evaluation_in_progress", async () => {
    service.agent.script.push({ kind: "reply", text: ALL_CLEAN, delayMs: 300 });
    const first = service.call("POST", "/data-quality/evaluate/table", TABLE);
    await new Promise((resolve) => setTimeout(resolve, 100));
    const second = await service.call("POST", "/data-quality/evaluate/table", TABLE);
    expect(second.status).toBe(409);
    expect(errorCode(second.body)).toBe("evaluation_in_progress");
    expect((await first).status).toBe(200);
  });

  test("15. a save failure is a 500 and the session is still deleted", async () => {
    service.agent.script.push({ kind: "reply", text: ALL_CLEAN });
    service.repository.failNextSave = new Error("disk full");
    const result = await service.call("POST", "/data-quality/evaluate/table", TABLE);
    expect(result.status).toBe(500);
    await settle();
    expect(service.agent.sessionsDeleted).toHaveLength(1);
  });

  test("an upstream that's down is 502", async () => {
    service.users.down = true;
    const result = await service.call("POST", "/data-quality/evaluate/table", TABLE);
    expect(result.status).toBe(502);
    expect(errorCode(result.body)).toBe("users_service_unavailable");
  });
});

/**
 * Reads the batch's column list from a prompt.
 * @param text - Prompt text.
 */
const batchOf = (text: string): string => /Check only these columns: (.*)/.exec(text)?.[1] ?? "";

/**
 * Reads an outputSchema's column enum.
 * @param schema - The outputSchema sent when the session was created.
 */
function enumOf(schema: unknown): unknown {
  const root = (schema as { schema: { properties: { clean: { items: { enum: unknown } } } } }).schema;
  return root.properties.clean.items.enum;
}

describe("speed-ups (speed-up plan)", () => {
  test("the sample is fetched once and sent with both queries; the schema enum is the batch", async () => {
    service.agent.script.push({ kind: "reply", text: ALL_CLEAN });
    await service.call("POST", "/data-quality/evaluate/table", TABLE);
    expect(service.warehouse.sampleCalls).toEqual([{ connectionId: CONNECTION.id, schema: "employee", table: "messy", rows: 20 }]);
    const prompt = service.agent.messages[0] ?? "";
    expect(prompt).toContain('["Active","ana@example.com","TRUE"]');
    expect(prompt).toContain('FROM "employee"."messy" AS t');
    expect(prompt).toContain("json_agg(");
    expect(enumOf(service.agent.sessionsCreated[0]?.outputSchema)).toEqual(["status", "email", "remote_work"]);
  });

  test("a table wider than a batch runs one session per batch in parallel, merged and saved once", async () => {
    await service.stop();
    service = createTestService({ batchColumns: 2 });
    service.agent.respond = (text) =>
      batchOf(text).includes('"status"')
        ? { kind: "reply", text: replyFor({ status: [{ issueId: "status_synonymous_values" }], email: [] }), delayMs: 50 }
        : { kind: "reply", text: replyFor({ remote_work: [{ issueId: "boolean_as_text" }] }), delayMs: 50 };
    const result = await service.call("POST", "/data-quality/evaluate/table", TABLE);
    expect(result.status).toBe(200);
    expect((result.body as EvaluationResult).columns.map((c) => [c.column, c.status])).toEqual([["status", 1.5], ["email", 0], ["remote_work", 1]]);
    expect(service.agent.messages.map(batchOf).sort()).toEqual(['"remote_work"', '"status", "email"']);
    expect(service.agent.sessionsCreated.map((s) => enumOf(s.outputSchema))).toContainEqual(["remote_work"]);
    expect(service.agent.peakSockets).toBe(2);
    expect(service.repository.saveCalls).toBe(1);
    expect(service.warehouse.sampleCalls).toHaveLength(1);
    await settle();
    expect(service.agent.sessionsDeleted).toHaveLength(2);
  });

  test("each batch's prompt still shows the whole table's columns", async () => {
    await service.stop();
    service = createTestService({ batchColumns: 2 });
    service.agent.respond = (text) =>
      ({ kind: "reply", text: batchOf(text).includes('"status"') ? replyFor({ status: [], email: [] }) : replyFor({ remote_work: [] }) });
    await service.call("POST", "/data-quality/evaluate/table", TABLE);
    for (const message of service.agent.messages) {
      expect(message).toContain('"status" text');
      expect(message).toContain('"remote_work" text');
    }
  });

  test("DQ_CONCURRENCY=1 runs batches one at a time with the same result", async () => {
    await service.stop();
    service = createTestService({ batchColumns: 1, concurrency: 1 });
    service.agent.respond = (text) => ({ kind: "reply", text: replyFor({ [JSON.parse(batchOf(text)) as string]: [] }), delayMs: 10 });
    const result = await service.call("POST", "/data-quality/evaluate/table", TABLE);
    expect((result.body as EvaluationResult).columns.map((c) => c.column)).toEqual(["status", "email", "remote_work"]);
    expect(service.agent.peakSockets).toBe(1);
    expect(service.agent.sessionsCreated).toHaveLength(3);
  });

  test("one failing batch cancels the others: its error is returned, every session deleted, nothing saved", async () => {
    await service.stop();
    service = createTestService({ batchColumns: 2 });
    service.agent.respond = (text) =>
      batchOf(text).includes('"status"')
        ? { kind: "hang" }
        : { kind: "error", error: "invalid_api_key", message: "The model provider rejected your API key." };
    const result = await service.call("POST", "/data-quality/evaluate/table", TABLE);
    expect(result.status).toBe(502);
    expect(errorCode(result.body)).toBe("agent_error");
    await settle();
    expect(service.agent.cancels).toBe(1);
    expect(service.agent.sessionsDeleted).toHaveLength(2);
    expect(service.repository.saveCalls).toBe(0);
  });

  test("a timeout across batches is 504; every session is deleted and nothing saved", async () => {
    await service.stop();
    service = createTestService({ batchColumns: 2, timeoutMs: 200 });
    service.agent.respond = (text) =>
      batchOf(text).includes('"status"') ? { kind: "reply", text: replyFor({ status: [], email: [] }) } : { kind: "hang" };
    const result = await service.call("POST", "/data-quality/evaluate/table", TABLE);
    expect(result.status).toBe(504);
    await settle();
    expect(service.agent.sessionsDeleted).toHaveLength(2);
    expect(service.repository.saveCalls).toBe(0);
  });

  test("a table whose sample comes back 404 is 404 before any session", async () => {
    service.warehouse.sampleMissing = true;
    const result = await service.call("POST", "/data-quality/evaluate/table", TABLE);
    expect(result.status).toBe(404);
    expect(service.agent.sessionsCreated).toHaveLength(0);
  });

  test("logs one timing line per check with each batch's requests, tool calls, fixes, and tokens", async () => {
    service.agent.script.push({ kind: "reply", text: "not json", toolCalls: 2 }, { kind: "reply", text: ALL_CLEAN });
    await service.call("POST", "/data-quality/evaluate/table", TABLE);
    expect(service.infos).toHaveLength(1);
    const line = service.infos[0] ?? "";
    expect(line).toContain("employee.messy");
    expect(line).toContain("3 columns");
    expect(line).toContain("1 batch");
    expect(line).toContain("ok");
    expect(line).toContain("3 requests");
    expect(line).toContain("2 tool calls");
    expect(line).toContain("1 fix");
    expect(line).toContain("200 in / 40 out tokens");
    expect(line).toMatch(/first frame \d/);
  });

  test("a failed check is logged with its error code; missing usage shows ?", async () => {
    service.agent.script.push({ kind: "reply", text: ALL_CLEAN, omitUsage: true });
    await service.call("POST", "/data-quality/evaluate/table", TABLE);
    expect(service.infos[0]).toContain("? requests");

    service.agent.script.push({ kind: "error", error: "agent_error", message: "boom" });
    await service.call("POST", "/data-quality/evaluate/table", TABLE);
    expect(service.infos[1]).toContain("failed (agent_error)");
  });
});

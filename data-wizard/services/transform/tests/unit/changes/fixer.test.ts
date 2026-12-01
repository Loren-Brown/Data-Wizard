/** Tests for POST /transform/fix: one fix through the fake agent (transform service plan). */
import { afterEach, beforeEach, describe, expect, test } from "bun:test";
import type { ChangeSet } from "../../../src/types.ts";
import { transformReply } from "../../helpers/fake-agent.ts";
import { CONNECTION, MYSQL_CONNECTION, OWNER_ID } from "../../helpers/fakes.ts";
import { createTestService, errorCode, errorField, type TestService } from "../../helpers/http-helpers.ts";

let service: TestService;

beforeEach(() => {
  service = createTestService();
});

afterEach(async () => {
  await service.stop();
});

const TARGET = { warehouseConnectionId: CONNECTION.id, schema: "employee", table: "messy", column: "status" };

/** Waits briefly for the session clean-up (it runs after the response). */
const settle = (): Promise<void> => new Promise((resolve) => setTimeout(resolve, 30));

/**
 * Applies a fix: runs it with a scripted reply, then approves it.
 * @param reply - The agent's reply.
 */
async function applyFix(reply: string): Promise<void> {
  service.agent.script.push({ kind: "reply", text: reply });
  expect((await service.call("POST", "/transform/fix", TARGET)).status).toBe(201);
  expect((await service.call("POST", `/transform/changes/${CONNECTION.id}/approve`)).status).toBe(200);
}

describe("a successful fix", () => {
  test("a valid first reply is saved as a draft: transformer session with the output schema, deleted afterwards", async () => {
    service.agent.script.push({ kind: "reply", text: transformReply() });
    const result = await service.call("POST", "/transform/fix", TARGET);
    expect(result.status).toBe(201);
    const changeSet = result.body as ChangeSet;
    expect(changeSet).toMatchObject({
      warehouseConnectionId: CONNECTION.id,
      target: { schema: "employee", table: "messy", column: "status" },
      issueIds: ["status_synonymous_values"],
      summary: "Status values now use one spelling per state.",
      status: "draft",
      tables: [{ schema: "employee", name: "messy_virtual", virtualOf: "messy", mode: "replace", version: 1, primaryKey: ["employee_id"] }],
    });
    expect(JSON.stringify(changeSet)).not.toContain("SELECT");

    expect(service.agent.sessionsCreated).toEqual([
      {
        id: expect.any(String) as string,
        warehouseConnectionId: CONNECTION.id,
        persona: "transformer",
        outputSchema: expect.objectContaining({ name: "transform_reply" }) as unknown,
      },
    ]);
    await settle();
    expect(service.agent.sessionsDeleted).toHaveLength(1);
    expect(service.repository.changeSets[0]?.userId).toBe(OWNER_ID);
    expect(service.infos.join(" ")).toContain("[transform] fix employee.messy.status: draft with 1 table(s)");
  });

  test("the prompt has the issue, the sample, and the macros; the check gets the compiled SQL", async () => {
    service.agent.script.push({ kind: "reply", text: transformReply() });
    await service.call("POST", "/transform/fix", TARGET);
    expect(service.agent.messages[0]).toContain("status_synonymous_values");
    expect(service.agent.messages[0]).toContain('"ana@example.com"');
    expect(service.agent.messages[0]).toContain("title_case(value)");
    expect(service.warehouse.checks[0]).toEqual([
      { name: "employee.messy", sql: 'SELECT t.employee_id, initcap(btrim((t.status)::text)) AS status FROM "employee"."messy" AS t' },
    ]);
    expect(service.repository.changeSets[0]?.versions[0]?.columns).toEqual([
      { name: "employee_id", type: "integer" },
      { name: "status", type: "text" },
    ]);
  });

  test("a table fix (no column) uses every column's issues", async () => {
    service.agent.script.push({ kind: "reply", text: transformReply() });
    const result = await service.call("POST", "/transform/fix", { ...TARGET, column: undefined });
    expect(result.status).toBe(201);
    expect(service.agent.messages[0]).toContain('table "employee"."messy"');
  });
});

describe("the repair loop", () => {
  test.each([
    ["an unknown source", transformReply([{ sql: "SELECT 1 AS employee_id FROM {{ source('employee', 'nope') }}" }]), "unknown table employee.nope"],
    ["no replace of the target", transformReply([{ name: "zones_fixed", mode: "new" }]), 'Return "employee"."messy" with mode "replace"'],
    ["a new table named like an original", transformReply([{}, { name: "zones", mode: "new" }]), "is an original table"],
    ["a primary key not in the output", transformReply([{ primaryKey: ["id"] }]), "primaryKey column(s) id"],
    ["malformed JSON", "Here is my plan…", "no JSON object"],
  ])("%s gets a repair message; a valid second reply is saved", async (_label, bad, message) => {
    service.agent.script.push({ kind: "reply", text: bad }, { kind: "reply", text: transformReply() });
    const result = await service.call("POST", "/transform/fix", TARGET);
    expect(result.status).toBe(201);
    expect(service.agent.messages).toHaveLength(2);
    expect(service.agent.messages[1]).toContain(message);
  });

  test("a check failure sends the Postgres message back", async () => {
    let calls = 0;
    service.warehouse.checkResult = (query) => {
      calls += 1;
      return calls === 1 ? 'invalid input syntax for type integer: "abc"' : { name: query.name, ok: true, columns: [{ name: "employee_id", type: "integer" }] };
    };
    service.agent.script.push({ kind: "reply", text: transformReply() }, { kind: "reply", text: transformReply() });
    expect((await service.call("POST", "/transform/fix", TARGET)).status).toBe(201);
    expect(service.agent.messages[1]).toContain('employee.messy: invalid input syntax for type integer: "abc"');
  });

  test("still failing after the fix attempts: 502 transform_invalid, nothing saved, session deleted", async () => {
    const bad = transformReply([{ sql: "SELECT {{ nope('x') }}" }]);
    service.agent.script.push({ kind: "reply", text: bad }, { kind: "reply", text: bad }, { kind: "reply", text: bad });
    const result = await service.call("POST", "/transform/fix", TARGET);
    expect(result.status).toBe(502);
    expect(errorCode(result.body)).toBe("transform_invalid");
    expect(service.agent.messages).toHaveLength(3);
    expect(service.repository.saveCalls).toBe(0);
    await settle();
    expect(service.agent.sessionsDeleted).toHaveLength(1);
  });
});

describe("editing in place and dependents", () => {
  test("a second fix sees the current virtual SQL and saves version 2", async () => {
    await applyFix(transformReply());
    service.agent.script.push({ kind: "reply", text: transformReply() });
    const result = await service.call("POST", "/transform/fix", TARGET);
    expect((result.body as ChangeSet).tables[0]?.version).toBe(2);
    expect(service.agent.messages[1]).toContain("return a complete replacement");
    expect(service.agent.messages[1]).toContain("{{ title_case('t.status') }}");
  });

  test("a current table that refs the changed table is checked too", async () => {
    await applyFix(
      transformReply([
        {},
        { name: "status_counts", mode: "new", sql: "SELECT status, count(*) AS n FROM {{ ref('employee', 'messy') }} GROUP BY status", primaryKey: [] },
      ]),
    );
    service.agent.script.push({ kind: "reply", text: transformReply() });
    await service.call("POST", "/transform/fix", TARGET);
    const checked = service.warehouse.checks.at(-1)?.map((query) => query.name);
    expect(checked).toEqual(["employee.messy", "employee.status_counts"]);
    expect(service.warehouse.checks.at(-1)?.[1]?.sql).toContain('WITH "dw__employee__messy" AS');
  });
});

describe("guards and lookups", () => {
  test("a fix while a draft is pending is 409 draft_pending before any session", async () => {
    service.agent.script.push({ kind: "reply", text: transformReply() });
    await service.call("POST", "/transform/fix", TARGET);
    const second = await service.call("POST", "/transform/fix", TARGET);
    expect(second.status).toBe(409);
    expect(errorCode(second.body)).toBe("draft_pending");
    expect(service.agent.sessionsCreated).toHaveLength(1);
  });

  test("a second fix while one runs is 409 fix_in_progress", async () => {
    service.agent.script.push({ kind: "reply", text: transformReply(), delayMs: 300 });
    const first = service.call("POST", "/transform/fix", TARGET);
    await new Promise((resolve) => setTimeout(resolve, 100));
    const second = await service.call("POST", "/transform/fix", TARGET);
    expect(errorCode(second.body)).toBe("fix_in_progress");
    expect((await first).status).toBe(201);
  });

  test.each([
    ["a column with no active issues", { ...TARGET, column: "email" }, 422, "no_issues"],
    ["an unknown column", { ...TARGET, column: "nope" }, 404, "not_found"],
    ["an unknown table", { ...TARGET, table: "nope" }, 404, "not_found"],
    ["an unknown connection", { ...TARGET, warehouseConnectionId: "00000000-0000-4000-8000-0000000000ff" }, 404, "not_found"],
    ["a non-Postgres connection", { ...TARGET, warehouseConnectionId: MYSQL_CONNECTION.id }, 422, "warehouse_not_supported"],
  ])("%s is %i %s, with no agent session", async (_label, body, status, code) => {
    const result = await service.call("POST", "/transform/fix", body);
    expect(result.status).toBe(status);
    expect(errorCode(result.body)).toBe(code);
    expect(service.agent.sessionsCreated).toHaveLength(0);
  });

  test("a table with no issues at all is 422 no_issues", async () => {
    service.dataQuality.issues.clear();
    expect(errorCode((await service.call("POST", "/transform/fix", { ...TARGET, column: undefined })).body)).toBe("no_issues");
  });

  test.each([
    ["a missing table", { warehouseConnectionId: CONNECTION.id, schema: "employee" }, "table"],
    ["a bad connection id", { ...TARGET, warehouseConnectionId: "x" }, "warehouseConnectionId"],
    ["an unknown field", { ...TARGET, sql: "DROP TABLE x" }, "sql"],
  ])("%s is 400 naming the field", async (_label, body, field) => {
    const result = await service.call("POST", "/transform/fix", body);
    expect(result.status).toBe(400);
    expect(errorField(result.body)).toBe(field);
  });

  test("the data quality service down is 502", async () => {
    service.dataQuality.down = true;
    expect(errorCode((await service.call("POST", "/transform/fix", TARGET)).body)).toBe("data_quality_service_unavailable");
  });

  test("an agent_not_configured frame is 409", async () => {
    service.agent.script.push({ kind: "error", error: "agent_not_configured", message: "Save an API key first." });
    expect(errorCode((await service.call("POST", "/transform/fix", TARGET)).body)).toBe("agent_not_configured");
  });

  test("no reply in time: 504 fix_timeout, cancel sent, nothing saved", async () => {
    await service.stop();
    service = createTestService({ timeoutMs: 200 });
    service.agent.script.push({ kind: "hang" });
    const result = await service.call("POST", "/transform/fix", TARGET);
    expect(result.status).toBe(504);
    expect(errorCode(result.body)).toBe("fix_timeout");
    await settle();
    expect(service.agent.cancels).toBe(1);
    expect(service.repository.saveCalls).toBe(0);
    expect(service.infos.join(" ")).toContain("failed (fix_timeout)");
  });
});

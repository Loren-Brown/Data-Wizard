/** Tests for approve, rollback, reset, the virtual endpoint, macros, and health (transform service plan). */
import { afterEach, beforeEach, describe, expect, test } from "bun:test";
import type { ChangeSet, VirtualTable } from "../../../src/types.ts";
import { transformReply } from "../../helpers/fake-agent.ts";
import { CONNECTION } from "../../helpers/fakes.ts";
import { createTestService, errorCode, errorField, TEST_ORIGIN, type TestService } from "../../helpers/http-helpers.ts";

let service: TestService;

beforeEach(() => {
  service = createTestService();
});

afterEach(async () => {
  await service.stop();
});

const TARGET = { warehouseConnectionId: CONNECTION.id, schema: "employee", table: "messy", column: "status" };
const CHANGES = `/transform/changes/${CONNECTION.id}`;
const VIRTUAL = `/transform/virtual/${CONNECTION.id}`;

/**
 * Runs a fix with a scripted reply (left as a draft).
 * @param reply - The agent's reply.
 */
async function draft(reply = transformReply()): Promise<void> {
  service.agent.script.push({ kind: "reply", text: reply });
  expect((await service.call("POST", "/transform/fix", TARGET)).status).toBe(201);
}

/** The names of the current virtual tables, with their origin and version. */
async function virtualTables(path = VIRTUAL): Promise<[string, string, number][]> {
  const body = (await service.call("GET", path)).body as { tables: VirtualTable[] };
  return body.tables.map((table) => [table.name, table.origin, table.version]);
}

describe("approve and rollback", () => {
  test("GET changes lists the draft, then approve applies it (newest first)", async () => {
    expect((await service.call("GET", CHANGES)).body).toEqual({ draft: null, applied: [] });
    await draft();
    const listed = (await service.call("GET", CHANGES)).body as { draft: ChangeSet; applied: ChangeSet[] };
    expect(listed.draft.status).toBe("draft");
    const approved = await service.call("POST", `${CHANGES}/approve`);
    expect((approved.body as ChangeSet).status).toBe("applied");
    expect((approved.body as ChangeSet).appliedAt).not.toBeNull();
    expect((await service.call("GET", CHANGES)).body).toMatchObject({ draft: null, applied: [{ status: "applied" }] });
  });

  test("approve with no draft is 409 no_draft", async () => {
    expect(errorCode((await service.call("POST", `${CHANGES}/approve`)).body)).toBe("no_draft");
  });

  test("rollback discards a draft, then undoes the latest applied change, then has nothing left", async () => {
    await draft();
    await service.call("POST", `${CHANGES}/approve`);
    await draft(transformReply([{ sql: "SELECT t.employee_id, upper(t.status) AS status FROM {{ source('employee', 'messy') }} AS t" }]));

    const discarded = await service.call("POST", `${CHANGES}/rollback`);
    expect((discarded.body as { rolledBack: ChangeSet }).rolledBack.status).toBe("discarded");
    expect(await virtualTables()).toEqual([["messy_virtual", "applied", 1]]);

    const undone = await service.call("POST", `${CHANGES}/rollback`);
    expect((undone.body as { rolledBack: ChangeSet }).rolledBack.status).toBe("rolled_back");
    expect(await virtualTables()).toEqual([]);

    expect(errorCode((await service.call("POST", `${CHANGES}/rollback`)).body)).toBe("nothing_to_roll_back");
  });

  test("rolling back a split removes the new table", async () => {
    await draft(transformReply([{}, { name: "employee_skills", mode: "new", primaryKey: [] }]));
    await service.call("POST", `${CHANGES}/approve`);
    expect((await virtualTables()).map(([name]) => name)).toEqual(["employee_skills_virtual", "messy_virtual"]);
    await service.call("POST", `${CHANGES}/rollback`);
    expect(await virtualTables()).toEqual([]);
  });

  test("reset disables everything: virtual is empty, a new fix is allowed, export has nothing", async () => {
    await draft();
    await service.call("POST", `${CHANGES}/approve`);
    await draft();
    expect((await service.call("DELETE", CHANGES)).status).toBe(204);
    expect(await virtualTables()).toEqual([]);
    expect((await service.call("GET", CHANGES)).body).toEqual({ draft: null, applied: [] });
    expect(service.repository.changeSets.every((changeSet) => changeSet.disabled)).toBe(true);
    await draft();
    expect(errorCode((await service.call("GET", `/transform/export/${CONNECTION.id}?format=sql`)).body)).toBe("nothing_to_export");
  });
});

describe("GET /transform/virtual", () => {
  test("serves the draft over the applied versions, with SQL compiled from the current templates", async () => {
    await draft();
    const body = (await service.call("GET", VIRTUAL)).body as { tables: VirtualTable[] };
    expect(body.tables).toEqual([
      {
        schema: "employee",
        name: "messy_virtual",
        virtualOf: "messy",
        mode: "replace",
        origin: "draft",
        changeSetId: expect.any(String) as string,
        version: 1,
        compiledSql: 'SELECT t.employee_id, initcap(btrim((t.status)::text)) AS status FROM "employee"."messy" AS t',
        columns: [
          { name: "employee_id", type: "integer" },
          { name: "status", type: "text" },
        ],
        primaryKey: ["employee_id"],
      },
    ]);
    expect(await virtualTables(`${VIRTUAL}?draft=false`)).toEqual([]);
  });

  test("a ref compiles to the current version of the table it names", async () => {
    await draft(
      transformReply([{}, { name: "status_counts", mode: "new", sql: "SELECT status FROM {{ ref('employee', 'messy') }}", primaryKey: [] }]),
    );
    const tables = ((await service.call("GET", VIRTUAL)).body as { tables: VirtualTable[] }).tables;
    expect(tables.find((table) => table.name === "status_counts_virtual")?.compiledSql).toContain('WITH "dw__employee__messy" AS (');
  });

  test.each([
    ["a bad id", "/transform/virtual/x", 400],
    ["a bad draft flag", `${VIRTUAL}?draft=maybe`, 400],
  ])("%s is %i", async (_label, path, status) => {
    expect((await service.call("GET", path)).status).toBe(status);
  });

  test("a bad draft flag names the field", async () => {
    expect(errorField((await service.call("GET", `${VIRTUAL}?draft=maybe`)).body)).toBe("draft");
  });
});

describe("macros, health, routing", () => {
  test("GET /transform/macros lists names, parameters, and descriptions (no SQL)", async () => {
    const body = (await service.call("GET", "/transform/macros")).body as { macros: { name: string; parameters: string[]; description: string }[] };
    expect(body.macros.find((macro) => macro.name === "split_list")).toEqual({
      name: "split_list",
      parameters: ["value", "separator"],
      description: expect.any(String) as string,
    });
    expect(JSON.stringify(body)).not.toContain("regexp_replace");
  });

  test("health is 200 with every dependency up, 503 naming one that's down", async () => {
    expect((await service.call("GET", "/transform/health")).body).toEqual({
      status: "ok",
      database: "ok",
      usersService: "ok",
      warehouseService: "ok",
      dataQualityService: "ok",
      agentService: "ok",
    });
    service.dataQuality.down = true;
    const down = await service.call("GET", "/transform/health");
    expect(down.status).toBe(503);
    expect(down.body).toMatchObject({ dataQualityService: "unreachable" });
  });

  test("CORS allows DELETE and exposes Content-Disposition; a wrong method is 405", async () => {
    const preflight = await service.call("OPTIONS", CHANGES);
    expect(preflight.status).toBe(204);
    expect(preflight.headers.get("Access-Control-Allow-Methods")).toContain("DELETE");
    expect(preflight.headers.get("Access-Control-Allow-Origin")).toBe(TEST_ORIGIN);
    expect(preflight.headers.get("Access-Control-Expose-Headers")).toBe("Content-Disposition");
    const wrong = await service.call("PUT", CHANGES);
    expect(wrong.status).toBe(405);
  });
});

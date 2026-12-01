/**
 * Full path over real HTTP: Bun.serve, the Postgres repository on
 * data-wizard, and the real agent client talking to the fake agent service
 * (warehouse and data quality are fakes). Transform service plan.
 */
import { afterAll, beforeAll, expect, test } from "bun:test";
import type { SQL, Server } from "bun";
import { createApp } from "../../src/app.ts";
import { createFixer } from "../../src/changes/fixer.ts";
import { createHttpAgentClient } from "../../src/clients/agent-client.ts";
import { MACROS, MACROS_BY_NAME } from "../../src/prompts/macro-catalog.ts";
import { createPostgresTransformRepository, type PostgresTransformRepository } from "../../src/storage/postgres-transform-repository.ts";
import type { ChangeSet, VirtualTable } from "../../src/types.ts";
import { startFakeAgent, transformReply, type FakeAgent } from "../helpers/fake-agent.ts";
import { CONNECTION, createFakeDataQualityClient, createFakeUsersClient, createFakeWarehouseClient } from "../helpers/fakes.ts";
import { config, createTempConnection, deleteTempUsers, openAdminConnection, requireDatabase } from "../helpers/integration-helpers.ts";

let admin: SQL;
let repository: PostgresTransformRepository;
let agent: FakeAgent;
let server: Server<undefined>;
let connectionId: string;

beforeAll(async () => {
  admin = openAdminConnection();
  await requireDatabase(admin);
  repository = createPostgresTransformRepository(config.database);
  agent = startFakeAgent();
  // A real connection row (the foreign keys need one), described as the fake warehouse.
  const temp = await createTempConnection(admin);
  connectionId = temp.connectionId;
  const users = createFakeUsersClient();
  users.getConnection = (id) => Promise.resolve(id === connectionId ? { ...CONNECTION, id: connectionId, userId: temp.userId } : null);
  const warehouse = createFakeWarehouseClient();
  const dataQuality = createFakeDataQualityClient();
  const agentClient = createHttpAgentClient({ baseUrl: agent.baseUrl, timeoutMs: 2000 });
  const fixer = createFixer({
    users,
    warehouse,
    dataQuality,
    agent: agentClient,
    repository,
    limits: { ...config.fix, timeoutMs: 5000 },
    macros: MACROS,
    logInfo: () => undefined,
  });
  const app = createApp({
    fixer,
    repository,
    users,
    warehouse,
    dataQuality,
    agent: agentClient,
    macros: MACROS_BY_NAME,
    corsOrigin: "http://localhost:3000",
  });
  server = Bun.serve({ hostname: "127.0.0.1", port: 0, fetch: app.handle });
});

afterAll(async () => {
  await server.stop(true);
  await agent.stop();
  await deleteTempUsers(admin);
  await repository.close();
  await admin.close();
});

/**
 * Calls the service.
 * @param method - HTTP method.
 * @param path - Path and query.
 * @param body - JSON body.
 */
async function call(method: string, path: string, body?: unknown): Promise<{ status: number; body: unknown; text: string }> {
  const init: RequestInit = { method };
  if (body !== undefined) {
    init.body = JSON.stringify(body);
    init.headers = { "Content-Type": "application/json" };
  }
  const response = await fetch(new URL(path, server.url), init);
  const text = await response.text();
  let parsed: unknown;
  try {
    parsed = text === "" ? null : (JSON.parse(text) as unknown);
  } catch {
    // An export body isn't JSON.
    parsed = null;
  }
  return { status: response.status, body: parsed, text };
}

test("fix → draft served as virtual → approve → export → rollback, stored in data-wizard", async () => {
  agent.script.push({ kind: "reply", text: transformReply([{}, { name: "employee_skills", mode: "new", primaryKey: [] }]) });
  const fixed = await call("POST", "/transform/fix", { warehouseConnectionId: connectionId, schema: "employee", table: "messy", column: "status" });
  expect(fixed.status).toBe(201);
  expect((fixed.body as ChangeSet).tables.map((t) => t.name)).toEqual(["employee_skills_virtual", "messy_virtual"]);

  const virtual = (await call("GET", `/transform/virtual/${connectionId}`)).body as { tables: VirtualTable[] };
  expect(virtual.tables.map((t) => [t.name, t.origin])).toEqual([
    ["employee_skills_virtual", "draft"],
    ["messy_virtual", "draft"],
  ]);

  expect((await call("POST", `/transform/changes/${connectionId}/approve`)).status).toBe(200);
  const exported = await call("GET", `/transform/export/${connectionId}?format=sql`);
  expect(exported.status).toBe(200);
  expect(exported.text).toContain('CREATE OR REPLACE VIEW "employee"."messy_virtual" AS');

  const rolledBack = await call("POST", `/transform/changes/${connectionId}/rollback`);
  expect((rolledBack.body as { rolledBack: ChangeSet }).rolledBack.status).toBe("rolled_back");
  expect(((await call("GET", `/transform/virtual/${connectionId}`)).body as { tables: unknown[] }).tables).toEqual([]);

  const [stored] = (await admin`
    SELECT count(*)::int AS versions FROM virtual_table_version WHERE connection_id = ${connectionId}`) as { versions: number }[];
  expect(stored?.versions).toBe(2);
});

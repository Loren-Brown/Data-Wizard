/**
 * Full path over real HTTP: Bun.serve, the Postgres repository on data-wizard,
 * and the real agent client talking to the fake agent service.
 */
import { afterAll, beforeAll, expect, test } from "bun:test";
import type { SQL, Server } from "bun";
import { createHttpAgentClient } from "../../src/clients/agent-client.ts";
import { createApp } from "../../src/app.ts";
import { createEvaluator } from "../../src/evaluation/evaluator.ts";
import { createPostgresQualityRepository, type PostgresQualityRepository } from "../../src/storage/postgres-quality-repository.ts";
import type { EvaluationResult } from "../../src/types.ts";
import { replyFor, startFakeAgent, type FakeAgent } from "../helpers/fake-agent.ts";
import { CONNECTION, createFakeUsersClient, createFakeWarehouseClient } from "../helpers/fakes.ts";
import { config, createTempConnection, deleteTempUsers, openAdminConnection, requireDatabase } from "../helpers/integration-helpers.ts";

let admin: SQL;
let repository: PostgresQualityRepository;
let agent: FakeAgent;
let server: Server<undefined>;
let connectionId: string;

beforeAll(async () => {
  admin = openAdminConnection();
  await requireDatabase(admin);
  repository = createPostgresQualityRepository(config.database);
  agent = startFakeAgent();
  // A real connection row (the foreign keys need one), described as the fake warehouse.
  const temp = await createTempConnection(admin);
  connectionId = temp.connectionId;
  const users = createFakeUsersClient();
  users.getConnection = (id) =>
    Promise.resolve(id === connectionId ? { ...CONNECTION, id: connectionId, userId: temp.userId } : null);
  const warehouse = createFakeWarehouseClient();
  const agentClient = createHttpAgentClient({ baseUrl: agent.baseUrl, timeoutMs: 2000 });
  const evaluator = createEvaluator({
    users,
    warehouse,
    agent: agentClient,
    repository,
    // Batches of 2: employee.messy (3 columns) runs as 2 parallel sessions.
    limits: { timeoutMs: 5000, fixAttempts: 1, maxColumns: 10, sampleRows: 20, batchColumns: 2, concurrency: 3, sampleValueChars: 60 },
  });
  const app = createApp({ evaluator, repository, users, warehouse, agent: agentClient, corsOrigin: "http://localhost:3000" });
  server = Bun.serve({ hostname: "127.0.0.1", port: 0, fetch: app.handle });
});

afterAll(async () => {
  await server.stop(true);
  await agent.stop();
  await deleteTempUsers(admin);
  await repository.close();
  await admin.close();
});

test("a table check over HTTP (two parallel batches) is stored once, and a re-check of one column marks its old issue stale", async () => {
  // The table check's batches are [status, email] and [remote_work]; the column re-check finds nothing.
  let remoteWorkChecks = 0;
  agent.respond = (text) => {
    if (text.includes('Check only these columns: "status", "email"')) {
      return { kind: "reply", text: replyFor({ status: [{ issueId: "status_synonymous_values" }], email: [] }) };
    }
    remoteWorkChecks += 1;
    return { kind: "reply", text: replyFor({ remote_work: remoteWorkChecks === 1 ? [{ issueId: "boolean_as_text" }] : [] }) };
  };
  const post = (path: string, body: unknown) =>
    fetch(new URL(path, server.url), { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(body) });

  const table = await post("/data-quality/evaluate/table", { warehouseConnectionId: connectionId, schema: "employee", table: "messy" });
  expect(table.status).toBe(200);
  expect(((await table.json()) as EvaluationResult).columns.map((c) => c.status)).toEqual([1.5, 0, 1]);
  expect(agent.sessionsCreated).toHaveLength(2);

  const column = await post("/data-quality/evaluate/column", {
    warehouseConnectionId: connectionId,
    schema: "employee",
    table: "messy",
    column: "remote_work",
  });
  expect(column.status).toBe(200);

  const results = (await (await fetch(new URL(`/data-quality/results/${connectionId}?schema=employee&table=messy`, server.url))).json()) as {
    columns: { column: string; status: number }[];
  };
  expect(results.columns.map((c) => [c.column, c.status])).toEqual([["email", 0], ["remote_work", 0], ["status", 1.5]]);

  const rows = (await admin`
    SELECT status FROM column_data_quality WHERE connection_id = ${connectionId} AND column_name = 'remote_work'`) as { status: string }[];
  expect(rows.map((row) => row.status)).toEqual(["stale"]);
});

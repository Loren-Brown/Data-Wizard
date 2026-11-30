/**
 * End-to-end over real HTTP and WebSocket: the scripted model calls getData,
 * which runs through the internal MCP server and the real SQL runner against
 * the demo warehouse. Needs the Postgres container.
 */
import { afterAll, beforeAll, expect, test } from "bun:test";
import { assistantMessage, functionCall } from "@openai/agents/testing";
import { createSqlRunner } from "../../src/sql-runner.ts";
import { CONNECTION } from "../helpers/fakes.ts";
import { createSession, isType, openChat, startHarness, type Harness } from "../helpers/harness.ts";

let harness: Harness;
const sql = createSqlRunner({ rowLimit: 20, statementTimeoutMs: 5000, connectTimeoutMs: 5000 });

beforeAll(() => {
  harness = startHarness();
  // Point Loren's connection at the real test warehouse and use the real runner.
  const connection = harness.users.connections.get(CONNECTION.id);
  if (connection) connection.address = process.env.TEST_WAREHOUSE_ADDRESS ?? "";
  harness.sql.query = (address, query) => sql.query(address, query);
});

afterAll(async () => {
  await harness.stop();
  await sql.close();
});

test("a getData call reads the real warehouse and the result reaches the client and the model", async () => {
  harness.model.enqueue(
    [functionCall("getData", { sql: "SELECT count(*)::int AS n FROM movie.links" }, { callId: "c1" })],
    [assistantMessage("Counted.")],
  );
  const chat = await openChat(harness, await createSession(harness, CONNECTION.id));
  chat.send({ type: "message", text: "How many links?" });
  await chat.waitFor(isType("done"));

  const result = chat.frames.find(isType("tool-result")) as { output: string } | undefined;
  const parsed = JSON.parse(result?.output ?? "{}") as { rows?: { n: number }[] };
  expect(parsed.rows?.[0]?.n).toBeGreaterThan(0);
  expect(JSON.stringify(harness.model.lastCall?.request.input)).toContain('\\"rowCount\\":1');
});

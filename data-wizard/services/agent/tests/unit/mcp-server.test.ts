/** Tests for the internal MCP tool server (agent plan cases 21–23). */
import { afterAll, beforeAll, describe, expect, test } from "bun:test";
import { MCPServerStreamableHttp } from "@openai/agents";
import type { Server } from "bun";
import { createMcpEndpoint, INTERNAL_TOKEN_HEADER, type McpEndpoint } from "../../src/mcp/server.ts";
import type { ToolContext } from "../../src/mcp/tools.ts";
import { CONNECTION, createFakeSqlRunner, createFakeWarehouseClient, SAM_CONNECTION } from "../helpers/fakes.ts";

const TOKEN = "test-internal-token";
const sql = createFakeSqlRunner();
const warehouse = createFakeWarehouseClient();

/** Two sessions, each bound to its own warehouse. */
const contexts = new Map<string, ToolContext>([
  ["session-a", { address: CONNECTION.address, loadDescription: () => warehouse.describe(CONNECTION.id), sql, maxChars: 20_000 }],
  ["session-b", { address: SAM_CONNECTION.address, loadDescription: () => warehouse.describe(SAM_CONNECTION.id), sql, maxChars: 20_000 }],
]);

let server: Server<undefined>;
let endpoint: McpEndpoint;

beforeAll(() => {
  endpoint = createMcpEndpoint({ internalToken: TOKEN, contextFor: (id) => contexts.get(id), cors: {} });
  server = Bun.serve({
    hostname: "127.0.0.1",
    port: 0,
    fetch: (request) => endpoint.handle(request, new URL(request.url).pathname.split("/").pop() ?? ""),
  });
});

afterAll(async () => {
  await endpoint.close();
  await server.stop(true);
});

/**
 * Connects the SDK's MCP client to one session's endpoint.
 * @param sessionId - Session id in the URL.
 * @param token - Internal token to send.
 */
async function connect(sessionId: string, token = TOKEN): Promise<MCPServerStreamableHttp> {
  const client = new MCPServerStreamableHttp({
    url: new URL(`/agent/mcp/${sessionId}`, server.url).toString(),
    requestInit: { headers: { [INTERNAL_TOKEN_HEADER]: token } },
  });
  await client.connect();
  return client;
}

/**
 * Calls one tool and returns its text.
 * @param client - Connected MCP client.
 * @param name - Tool name.
 * @param args - Tool arguments.
 */
async function callText(client: MCPServerStreamableHttp, name: string, args: Record<string, unknown>): Promise<string> {
  const content = await client.callTool(name, args);
  return content.map((part) => ("text" in part && typeof part.text === "string" ? part.text : "")).join("");
}

describe("internal MCP server", () => {
  test("21. lists exactly getTableSchema and getData, with their input schemas", async () => {
    const client = await connect("session-a");
    const tools = await client.listTools();
    expect(tools.map((tool) => tool.name).sort()).toEqual(["getData", "getTableSchema"]);
    const schemaTool = tools.find((tool) => tool.name === "getTableSchema");
    expect(schemaTool?.inputSchema.required).toEqual(["schema", "table"]);
    const dataTool = tools.find((tool) => tool.name === "getData");
    expect(dataTool?.inputSchema.required).toEqual(["sql"]);
    await client.close();
  });

  test("22. getTableSchema returns columns for the session's warehouse", async () => {
    const client = await connect("session-a");
    const text = await callText(client, "getTableSchema", { schema: "movie", table: "ratings" });
    expect(text).toContain('"name": "rating"');
    expect(warehouse.describeCalls.at(-1)).toBe(CONNECTION.id);
    await client.close();
  });

  test("23. each session's tools use only its own warehouse; no tool takes a connection", async () => {
    const a = await connect("session-a");
    const b = await connect("session-b");
    await callText(a, "getData", { sql: "SELECT 1" });
    await callText(b, "getData", { sql: "SELECT 2" });
    expect(sql.calls.slice(-2)).toEqual([
      [CONNECTION.address, "SELECT 1"],
      [SAM_CONNECTION.address, "SELECT 2"],
    ]);
    for (const tool of await a.listTools()) {
      expect(Object.keys(tool.inputSchema.properties)).not.toContain("warehouseConnectionId");
    }
    await a.close();
    await b.close();
  });

  test.each([
    ["no token", undefined],
    ["a wrong token", "wrong-token-value!!"],
  ])("22. %s gets 401", async (_label, token) => {
    const headers: Record<string, string> = { "Content-Type": "application/json", Accept: "application/json, text/event-stream" };
    if (token !== undefined) headers[INTERNAL_TOKEN_HEADER] = token;
    const response = await fetch(new URL("/agent/mcp/session-a", server.url), {
      method: "POST",
      headers,
      body: JSON.stringify({ jsonrpc: "2.0", id: 1, method: "tools/list" }),
    });
    expect(response.status).toBe(401);
  });

  test("22. an unknown session gets 404", async () => {
    const response = await fetch(new URL("/agent/mcp/no-such-session", server.url), {
      method: "POST",
      headers: { [INTERNAL_TOKEN_HEADER]: TOKEN, "Content-Type": "application/json" },
      body: JSON.stringify({ jsonrpc: "2.0", id: 1, method: "tools/list" }),
    });
    expect(response.status).toBe(404);
  });
});

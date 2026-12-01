/**
 * Agent service entry point. Reads configuration, wires the users and
 * warehouse clients, the SQL runner, and OpenRouter model providers into the
 * app, and serves it with Bun.serve (HTTP and WebSockets). Start with
 * `bun run dev` or `bun run start`, which load `.env.example` and then `.env`.
 * Sessions, sockets, and warehouse connections are closed on SIGINT/SIGTERM.
 */
import { setTracingDisabled } from "@openai/agents";
import { createApp } from "./app.ts";
import { createChatCompletionsProviderFactory } from "./agent/model-provider.ts";
import type { SocketData } from "./chat/socket.ts";
import { loadConfig } from "./config.ts";
import { createSqlRunner } from "./sql-runner.ts";
import { createHttpUsersClient } from "./users-client.ts";
import { createHttpWarehouseClient } from "./warehouse-client.ts";

/** How often idle sessions are swept. */
const SWEEP_INTERVAL_MS = 60_000;

// Traces would be sent to OpenAI (with user data) and fail with an OpenRouter key.
setTracingDisabled(true);

const config = loadConfig(process.env);
const users = createHttpUsersClient({ baseUrl: config.usersServiceUrl, timeoutMs: config.upstreamTimeoutMs });
const warehouse = createHttpWarehouseClient({ baseUrl: config.warehouseServiceUrl, timeoutMs: config.upstreamTimeoutMs });
const sql = createSqlRunner({
  rowLimit: config.tools.queryRowLimit,
  statementTimeoutMs: config.tools.queryTimeoutMs,
  connectTimeoutMs: config.upstreamTimeoutMs,
});

// The agent reaches its own MCP endpoint over loopback; a wildcard bind
// address is reached through 127.0.0.1.
const selfHost = config.host === "0.0.0.0" || config.host === "::" ? "127.0.0.1" : config.host;
const selfUrl = `http://${selfHost}:${String(config.port)}`;

const app = createApp({
  users,
  warehouse,
  sql,
  modelProviderFor: createChatCompletionsProviderFactory(config.modelApiBaseUrl),
  corsOrigin: config.corsOrigin,
  maxTurns: config.maxTurns,
  inspectorMaxTurns: config.inspectorMaxTurns,
  transformerMaxTurns: config.transformerMaxTurns,
  sessionTtlMinutes: config.sessionTtlMinutes,
  toolOutputMaxChars: config.tools.toolOutputMaxChars,
  internalToken: crypto.randomUUID() + crypto.randomUUID(),
  selfUrl: () => selfUrl,
});

const server = Bun.serve<SocketData>({
  hostname: config.host,
  port: config.port,
  fetch: app.fetch,
  websocket: app.websocket,
});
console.log(`Agent service listening on ${server.url.toString()} (models via ${config.modelApiBaseUrl})`);

const sweeper = setInterval(() => void app.removeExpiredSessions(), SWEEP_INTERVAL_MS);

for (const [name, client, script] of [
  ["users", users, "./scripts/dev/services/users/run.sh"],
  ["warehouse", warehouse, "./scripts/dev/services/warehouse/run.sh"],
] as const) {
  if (!(await client.ping())) console.warn(`Warning: cannot reach the ${name} service. Start it with ${script}.`);
}

/** Ends every session, stops the server, and closes warehouse connections, then exits. */
async function shutdown(): Promise<void> {
  clearInterval(sweeper);
  await app.close();
  await server.stop();
  await sql.close();
  process.exit(0);
}

process.on("SIGINT", () => void shutdown());
process.on("SIGTERM", () => void shutdown());

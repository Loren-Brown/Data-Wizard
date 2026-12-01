/**
 * Transform service entry point. Reads configuration, wires the users,
 * warehouse, data quality, and agent clients, the Postgres repository, and
 * the fixer into the app, and serves it with Bun.serve. NOT A SECURE SERVICE:
 * no authentication (POC). Start with `bun run dev` or `bun run start`, which
 * load `.env.example` and then `.env`. Running fixes are aborted and the pool
 * closed on SIGINT/SIGTERM.
 */
import { createApp } from "./app.ts";
import { createFixer } from "./changes/fixer.ts";
import { createHttpAgentClient } from "./clients/agent-client.ts";
import { createHttpDataQualityClient } from "./clients/data-quality-client.ts";
import { createHttpUsersClient } from "./clients/users-client.ts";
import { createHttpWarehouseClient } from "./clients/warehouse-client.ts";
import { loadConfig } from "./config.ts";
import { MACROS, MACROS_BY_NAME } from "./prompts/macro-catalog.ts";
import { createPostgresTransformRepository } from "./storage/postgres-transform-repository.ts";

const config = loadConfig(process.env);
const timeoutMs = config.upstreamTimeoutMs;
const users = createHttpUsersClient({ baseUrl: config.usersServiceUrl, timeoutMs });
// The warehouse check runs every query plus a trial read, so it gets the fix's longer timeout.
const warehouse = createHttpWarehouseClient({ baseUrl: config.warehouseServiceUrl, timeoutMs: Math.max(timeoutMs, 60_000) });
const dataQuality = createHttpDataQualityClient({ baseUrl: config.dataQualityServiceUrl, timeoutMs });
const agent = createHttpAgentClient({ baseUrl: config.agentServiceUrl, timeoutMs });
const repository = createPostgresTransformRepository(config.database);
const fixer = createFixer({ users, warehouse, dataQuality, agent, repository, limits: config.fix, macros: MACROS });
const app = createApp({ fixer, repository, users, warehouse, dataQuality, agent, macros: MACROS_BY_NAME, corsOrigin: config.corsOrigin });

const server = Bun.serve({
  hostname: config.host,
  port: config.port,
  fetch: app.handle,
  // Fixes wait for the agent for up to TF_TIMEOUT_MS; Bun's default idle
  // timeout (10 s) would cut them off. 255 s is Bun's maximum.
  idleTimeout: Math.min(255, Math.ceil(config.fix.timeoutMs / 1000) + 15),
});
console.log(`Transform service listening on ${server.url.toString()} (NOT SECURE: local development only)`);

for (const [name, client, script] of [
  ["users", users, "./scripts/dev/services/users/run.sh"],
  ["warehouse", warehouse, "./scripts/dev/services/warehouse/run.sh"],
  ["data quality", dataQuality, "./scripts/dev/services/data-quality/run.sh"],
  ["agent", agent, "./scripts/dev/services/agent/run.sh"],
] as const) {
  if (!(await client.ping())) console.warn(`Warning: cannot reach the ${name} service. Start it with ${script}.`);
}
if (!(await repository.ping())) {
  console.warn("Warning: cannot reach the data-wizard database. Start it with ./scripts/dev/databases/setup.sh.");
}

/** Aborts running fixes, stops the server, and closes the pool, then exits. */
async function shutdown(): Promise<void> {
  fixer.abortAll();
  await server.stop();
  await repository.close();
  process.exit(0);
}

process.on("SIGINT", () => void shutdown());
process.on("SIGTERM", () => void shutdown());

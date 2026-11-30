/**
 * Data quality service entry point. Reads configuration, wires the users,
 * warehouse, and agent clients and the Postgres repository into the app, and
 * serves it with Bun.serve. NOT A SECURE SERVICE: no authentication (POC).
 * Start with `bun run dev` or `bun run start`, which load `.env.example` and
 * then `.env`. Running checks are aborted and the pool closed on SIGINT/SIGTERM.
 */
import { createHttpAgentClient } from "./clients/agent-client.ts";
import { createApp } from "./app.ts";
import { loadConfig } from "./config.ts";
import { createEvaluator } from "./evaluation/evaluator.ts";
import { createPostgresQualityRepository } from "./storage/postgres-quality-repository.ts";
import { createHttpUsersClient } from "./clients/users-client.ts";
import { createHttpWarehouseClient } from "./clients/warehouse-client.ts";

const config = loadConfig(process.env);
const users = createHttpUsersClient({ baseUrl: config.usersServiceUrl, timeoutMs: config.upstreamTimeoutMs });
const warehouse = createHttpWarehouseClient({ baseUrl: config.warehouseServiceUrl, timeoutMs: config.upstreamTimeoutMs });
const agent = createHttpAgentClient({ baseUrl: config.agentServiceUrl, timeoutMs: config.upstreamTimeoutMs });
const repository = createPostgresQualityRepository(config.database);
const evaluator = createEvaluator({ users, warehouse, agent, repository, limits: config.evaluation });
const app = createApp({ evaluator, repository, users, warehouse, agent, corsOrigin: config.corsOrigin });

const server = Bun.serve({
  hostname: config.host,
  port: config.port,
  fetch: app.handle,
  // Checks wait for the agent for up to DQ_TIMEOUT_MS; Bun's default idle
  // timeout (10 s) would cut them off. 255 s is Bun's maximum.
  idleTimeout: Math.min(255, Math.ceil(config.evaluation.timeoutMs / 1000) + 15),
});
console.log(`Data quality service listening on ${server.url.toString()} (NOT SECURE: local development only)`);

for (const [name, client, script] of [
  ["users", users, "./scripts/dev/services/users/run.sh"],
  ["warehouse", warehouse, "./scripts/dev/services/warehouse/run.sh"],
  ["agent", agent, "./scripts/dev/services/agent/run.sh"],
] as const) {
  if (!(await client.ping())) console.warn(`Warning: cannot reach the ${name} service. Start it with ${script}.`);
}
if (!(await repository.ping())) {
  console.warn("Warning: cannot reach the data-wizard database. Start it with ./scripts/dev/databases/setup.sh.");
}

/** Aborts running checks, stops the server, and closes the pool, then exits. */
async function shutdown(): Promise<void> {
  evaluator.abortAll();
  await server.stop();
  await repository.close();
  process.exit(0);
}

process.on("SIGINT", () => void shutdown());
process.on("SIGTERM", () => void shutdown());

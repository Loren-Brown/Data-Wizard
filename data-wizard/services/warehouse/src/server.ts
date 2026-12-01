/**
 * Warehouse service entry point. Reads configuration, wires the users and
 * transform clients and the Bun.sql gateway into the app, and serves it with Bun.serve. Start
 * with `bun run dev` or `bun run start`, which load `.env.example` and then
 * `.env`. Warehouse connections are closed on SIGINT/SIGTERM.
 */
import { createApp } from "./app.ts";
import { loadConfig } from "./config.ts";
import { createSqlWarehouseGateway } from "./gateway/sql-warehouse-gateway.ts";
import { createHttpTransformClient } from "./clients/transform-client.ts";
import { createHttpUsersClient } from "./clients/users-client.ts";

const config = loadConfig(process.env);
const users = createHttpUsersClient({ baseUrl: config.usersServiceUrl, timeoutMs: config.upstreamTimeoutMs });
const transforms = createHttpTransformClient({ baseUrl: config.transformServiceUrl, timeoutMs: config.upstreamTimeoutMs });
const warehouses = createSqlWarehouseGateway(config.warehouse);
const app = createApp({ users, warehouses, transforms, corsOrigin: config.corsOrigin });

const server = Bun.serve({ hostname: config.host, port: config.port, fetch: app.handle });
console.log(`Warehouse service listening on ${server.url.toString()} (users service ${config.usersServiceUrl})`);

if (!(await users.ping())) {
  console.warn(
    `Warning: cannot reach the users service at ${config.usersServiceUrl}. ` +
      "Start it with ./scripts/dev/services/users/run.sh.",
  );
}

/** Stops the server and closes warehouse connections, then exits. */
async function shutdown(): Promise<void> {
  await server.stop();
  await warehouses.close();
  process.exit(0);
}

process.on("SIGINT", () => void shutdown());
process.on("SIGTERM", () => void shutdown());

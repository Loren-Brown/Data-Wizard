/**
 * Users service entry point. Reads configuration, connects to Postgres, and
 * serves the API with Bun.serve. Start with `bun run dev` or `bun run start`,
 * which load `.env.example` and then `.env`.
 */
import { createApp } from "./app.ts";
import { loadConfig } from "./config.ts";
import { createPostgresRepository } from "./storage/postgres-repository.ts";
import { createSecretBox } from "./secret-box.ts";

const config = loadConfig(process.env);
const repository = createPostgresRepository(config.database);
const secretBox = createSecretBox(config.agentSettingsEncryptionKey);
const app = createApp({ repository, secretBox, corsOrigin: config.corsOrigin });

const server = Bun.serve({ hostname: config.host, port: config.port, fetch: app.handle });

const database = `${config.database.hostname}:${String(config.database.port)}/${config.database.database}`;
console.log(`Users service listening on ${server.url.toString()} (database ${database})`);
if (!(await repository.ping())) {
  console.warn(`Warning: cannot reach ${database}. Start it with ./scripts/dev/databases/setup.sh.`);
}

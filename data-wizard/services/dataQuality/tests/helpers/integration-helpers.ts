/**
 * Integration-test helpers: a direct connection to the data-wizard database
 * for creating a temporary user and connection. Everything created here is
 * removed afterwards (quality rows go with the cascade).
 */
import { SQL } from "bun";
import { loadConfig, type ServiceConfig } from "../../src/config.ts";

/** Config built from .env.example (loaded by the test preload). */
export const config: ServiceConfig = loadConfig(process.env);

/** Opens a direct connection to data-wizard for test setup. */
export function openAdminConnection(): SQL {
  return new SQL({ ...config.database, max: 1 });
}

/**
 * Fails fast with a clear message when the database is unreachable.
 * @param db - Connection to check.
 */
export async function requireDatabase(db: SQL): Promise<void> {
  try {
    await db`SELECT 1`;
  } catch (error) {
    throw new Error("Cannot reach the data-wizard database. Start it with ./scripts/dev/databases/setup.sh.", {
      cause: error,
    });
  }
}

/**
 * Creates a temporary user with one warehouse connection.
 * @param db - Admin connection.
 * @returns The user and connection ids.
 */
export async function createTempConnection(db: SQL): Promise<{ userId: string; connectionId: string }> {
  const email = `it-dq-${crypto.randomUUID()}@data-wizard.test`;
  const [user] = (await db`
    INSERT INTO users (first_name, last_name, email) VALUES ('Quality', 'Test', ${email}) RETURNING uuid`) as {
    uuid: string;
  }[];
  if (!user) throw new Error("Failed to create a temporary user");
  const [connection] = (await db`
    INSERT INTO warehouse_connections (user_id, name, environment, address)
    VALUES (${user.uuid}, 'Temp', 'test', 'postgresql://nowhere') RETURNING uuid`) as { uuid: string }[];
  if (!connection) throw new Error("Failed to create a temporary connection");
  return { userId: user.uuid, connectionId: connection.uuid };
}

/**
 * Deletes every temporary user from {@link createTempConnection} (and, by
 * cascade, their connections and quality rows).
 * @param db - Admin connection.
 */
export async function deleteTempUsers(db: SQL): Promise<void> {
  await db`DELETE FROM users WHERE email LIKE 'it-dq-%@data-wizard.test'`;
}

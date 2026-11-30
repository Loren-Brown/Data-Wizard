/**
 * Integration-test helpers: a direct database connection for creating and
 * removing temporary users. Tests never modify the seeded data and never
 * touch the container.
 */
import { SQL } from "bun";
import { loadConfig, type ServiceConfig } from "../../src/config.ts";

/** Seeded default user (scripts/dev/databases/sql/11-data-wizard-seed.sql). */
export const LOREN_ID = "00000000-0000-4000-8000-000000000001";

/** Config built from .env.example (loaded by the test preload). */
export const config: ServiceConfig = loadConfig(process.env);

/** Opens a direct connection to the data-wizard database for test setup. */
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
    throw new Error(
      `Cannot reach the data-wizard database at ${config.database.hostname}:${String(config.database.port)}. ` +
        "Start it with ./scripts/dev/databases/setup.sh.",
      { cause: error },
    );
  }
}

/**
 * Creates a temporary user with a unique email and no preferences row.
 * @param db - Admin connection.
 * @returns The new user's id and email.
 */
export async function createTempUser(db: SQL): Promise<{ userId: string; email: string }> {
  const email = `it-${crypto.randomUUID()}@data-wizard.test`;
  const [row] = (await db`
    INSERT INTO users (first_name, last_name, email)
    VALUES ('Integration', 'Test', ${email}) RETURNING uuid`) as { uuid: string }[];
  if (!row) throw new Error("Failed to create a temporary user");
  return { userId: row.uuid, email };
}

/**
 * Deletes temporary users created by {@link createTempUser}. Their
 * preferences and connections are removed by the database's cascade.
 * @param db - Admin connection.
 */
export async function deleteTempUsers(db: SQL): Promise<void> {
  await db`DELETE FROM users WHERE email LIKE 'it-%@data-wizard.test'`;
}

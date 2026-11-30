/**
 * Integration-test helpers: the demo warehouse address, the service config,
 * and fail-fast checks with clear messages when something isn't running.
 * Tests only read; they never modify the warehouse or touch the container.
 */
import { SQL } from "bun";
import { loadConfig, type ServiceConfig } from "../../src/config.ts";

/** Seeded default user (scripts/dev/databases/sql/11-data-wizard-seed.sql). */
export const LOREN_ID = "00000000-0000-4000-8000-000000000001";

/** Config built from .env.example (loaded by the test preload). */
export const config: ServiceConfig = loadConfig(process.env);

/** The local demo warehouse, from TEST_WAREHOUSE_ADDRESS in .env.example. */
export const DEMO_ADDRESS: string = ((): string => {
  const address = process.env.TEST_WAREHOUSE_ADDRESS;
  if (address === undefined || address === "") throw new Error("TEST_WAREHOUSE_ADDRESS is not set (see .env.example)");
  return address;
})();

/** Fails fast with a clear message when the demo warehouse is unreachable. */
export async function requireWarehouse(): Promise<void> {
  const sql = new SQL(DEMO_ADDRESS, { max: 1, connectionTimeout: 3 });
  try {
    await sql`SELECT 1`;
  } catch (error) {
    throw new Error("Cannot reach demo-warehouse. Start it with ./scripts/dev/databases/setup.sh.", { cause: error });
  } finally {
    await sql.close();
  }
}

/** Fails fast with a clear message when the users service is not running. */
export async function requireUsersService(): Promise<void> {
  const url = `${config.usersServiceUrl}/users/health`;
  try {
    const response = await fetch(url, { signal: AbortSignal.timeout(3000) });
    if (response.status !== 200) throw new Error(`status ${String(response.status)}`);
  } catch (error) {
    throw new Error(`The users service is not healthy at ${url}. Start it with ./scripts/dev/services/users/run.sh.`, {
      cause: error,
    });
  }
}

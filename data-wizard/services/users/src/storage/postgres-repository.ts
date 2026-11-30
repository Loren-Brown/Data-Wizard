/**
 * UsersRepository backed by the data-wizard Postgres database, using Bun's
 * built-in client (`Bun.sql`). Converts snake_case rows to the API's
 * camelCase types, and database constraint errors to HttpErrors.
 */
import { SQL } from "bun";
import type { DatabaseConfig } from "../config.ts";
import { HttpError, notFound } from "../http.ts";
import type { UsersRepository } from "./repository.ts";
import type { Connection, EncryptedSecret, Environment, Preferences, StoredAgentSettings, User } from "../types.ts";

/** Repository plus a way to close its connection pool. */
export interface PostgresRepository extends UsersRepository {
  close(): Promise<void>;
}

interface UserRow {
  uuid: string;
  first_name: string;
  last_name: string;
  email: string;
}

interface PreferencesRow {
  user_id: string;
  dark_mode: boolean;
  dev_mode: boolean;
}

interface ConnectionRow {
  uuid: string;
  user_id: string;
  name: string;
  environment: Environment;
  address: string;
}

interface AgentSettingsRow {
  user_id: string;
  model: string;
  api_key_ciphertext: Uint8Array | null;
  api_key_iv: Uint8Array | null;
  api_key_hint: string | null;
  updated_at: Date;
}

/** Converts a users row to a User. */
const toUser = (row: UserRow): User => ({
  userId: row.uuid,
  firstName: row.first_name,
  lastName: row.last_name,
  email: row.email,
});

/** Converts an app_preferences row to Preferences. */
const toPreferences = (row: PreferencesRow): Preferences => ({
  userId: row.user_id,
  darkMode: row.dark_mode,
  devMode: row.dev_mode,
});

/** Converts a warehouse_connections row to a Connection. */
const toConnection = (row: ConnectionRow): Connection => ({
  id: row.uuid,
  userId: row.user_id,
  name: row.name,
  environment: row.environment,
  address: row.address,
});

/** Converts an agent_settings row to StoredAgentSettings. */
function toAgentSettings(row: AgentSettingsRow): StoredAgentSettings {
  // The table's CHECK guarantees both columns are set or both are null.
  const apiKey: EncryptedSecret | null =
    row.api_key_ciphertext && row.api_key_iv
      ? { ciphertext: new Uint8Array(row.api_key_ciphertext), iv: new Uint8Array(row.api_key_iv) }
      : null;
  return {
    userId: row.user_id,
    model: row.model,
    apiKey,
    apiKeyHint: row.api_key_hint,
    updatedAt: row.updated_at.toISOString(),
  };
}

/** Postgres SQLSTATE codes this repository translates. */
const CHECK_VIOLATION = "23514";
const FOREIGN_KEY_VIOLATION = "23503";

/**
 * Runs a write and translates constraint violations into HttpErrors, so a
 * database-level rejection is a 4xx rather than a 500.
 * @param write - The query to run.
 */
async function translateConstraintErrors<T>(write: () => Promise<T>): Promise<T> {
  try {
    return await write();
  } catch (error) {
    const sqlState = (error as { errno?: unknown }).errno;
    if (sqlState === CHECK_VIOLATION) {
      throw new HttpError(400, "validation_failed", "environment must be one of demo, developer, test, production", "environment");
    }
    if (sqlState === FOREIGN_KEY_VIOLATION) throw notFound("User");
    throw error;
  }
}

/**
 * Creates the Postgres repository with its own connection pool.
 * @param database - Connection settings.
 */
export function createPostgresRepository(database: DatabaseConfig): PostgresRepository {
  const sql = new SQL({ ...database });

  return {
    async ping() {
      try {
        await sql`SELECT 1`;
        return true;
      } catch {
        return false;
      }
    },

    async findUserByEmail(email) {
      const rows = (await sql`
        SELECT uuid, first_name, last_name, email FROM users
        WHERE lower(email) = lower(${email.trim()})
        LIMIT 1`) as UserRow[];
      const [row] = rows;
      return row ? toUser(row) : null;
    },

    async userExists(userId) {
      const rows = (await sql`SELECT 1 FROM users WHERE uuid = ${userId}`) as unknown[];
      return rows.length > 0;
    },

    async getPreferences(userId) {
      const rows = (await sql`
        SELECT user_id, dark_mode, dev_mode FROM app_preferences
        WHERE user_id = ${userId}`) as PreferencesRow[];
      const [row] = rows;
      return row ? toPreferences(row) : null;
    },

    async upsertPreferences(userId, update) {
      // A NULL parameter means "leave unchanged" (or false for a new row).
      const darkMode = update.darkMode ?? null;
      const devMode = update.devMode ?? null;
      const rows = await translateConstraintErrors(
        async () =>
          (await sql`
            INSERT INTO app_preferences (user_id, dark_mode, dev_mode)
            VALUES (${userId}, coalesce(${darkMode}::boolean, false), coalesce(${devMode}::boolean, false))
            ON CONFLICT (user_id) DO UPDATE SET
              dark_mode = coalesce(${darkMode}::boolean, app_preferences.dark_mode),
              dev_mode  = coalesce(${devMode}::boolean, app_preferences.dev_mode)
            RETURNING user_id, dark_mode, dev_mode`) as PreferencesRow[],
      );
      const [row] = rows;
      if (!row) throw new Error("Upsert returned no row");
      return toPreferences(row);
    },

    async listConnections(userId) {
      const rows = (await sql`
        SELECT uuid, user_id, name, environment, address FROM warehouse_connections
        WHERE user_id = ${userId}
        ORDER BY name, uuid`) as ConnectionRow[];
      return rows.map(toConnection);
    },

    async getConnection(id) {
      const rows = (await sql`
        SELECT uuid, user_id, name, environment, address FROM warehouse_connections
        WHERE uuid = ${id}`) as ConnectionRow[];
      const [row] = rows;
      return row ? toConnection(row) : null;
    },

    async createConnection(input) {
      const rows = await translateConstraintErrors(
        async () =>
          (await sql`
            INSERT INTO warehouse_connections (user_id, name, environment, address)
            VALUES (${input.userId}, ${input.name}, ${input.environment}, ${input.address})
            RETURNING uuid, user_id, name, environment, address`) as ConnectionRow[],
      );
      const [row] = rows;
      if (!row) throw new Error("Insert returned no row");
      return toConnection(row);
    },

    async updateConnection(id, fields) {
      const rows = await translateConstraintErrors(
        async () =>
          (await sql`
            UPDATE warehouse_connections
            SET name = ${fields.name}, environment = ${fields.environment}, address = ${fields.address}
            WHERE uuid = ${id}
            RETURNING uuid, user_id, name, environment, address`) as ConnectionRow[],
      );
      const [row] = rows;
      return row ? toConnection(row) : null;
    },

    async deleteConnection(id) {
      const rows = (await sql`
        DELETE FROM warehouse_connections WHERE uuid = ${id} RETURNING uuid`) as unknown[];
      return rows.length > 0;
    },

    async getAgentSettings(userId) {
      const rows = (await sql`
        SELECT user_id, model, api_key_ciphertext, api_key_iv, api_key_hint, updated_at
        FROM agent_settings WHERE user_id = ${userId}`) as AgentSettingsRow[];
      const [row] = rows;
      return row ? toAgentSettings(row) : null;
    },

    async saveAgentSettings(userId, write) {
      // When no new key is given, the stored key columns are kept as they are.
      const replaceKey = write.apiKey !== undefined;
      const ciphertext = write.apiKey ? Buffer.from(write.apiKey.secret.ciphertext) : null;
      const iv = write.apiKey ? Buffer.from(write.apiKey.secret.iv) : null;
      const hint = write.apiKey?.hint ?? null;
      const rows = await translateConstraintErrors(
        async () =>
          (await sql`
            INSERT INTO agent_settings (user_id, model, api_key_ciphertext, api_key_iv, api_key_hint)
            VALUES (${userId}, ${write.model}, ${ciphertext}::bytea, ${iv}::bytea, ${hint}::text)
            ON CONFLICT (user_id) DO UPDATE SET
              model = EXCLUDED.model,
              api_key_ciphertext = CASE WHEN ${replaceKey}::boolean
                THEN EXCLUDED.api_key_ciphertext ELSE agent_settings.api_key_ciphertext END,
              api_key_iv = CASE WHEN ${replaceKey}::boolean
                THEN EXCLUDED.api_key_iv ELSE agent_settings.api_key_iv END,
              api_key_hint = CASE WHEN ${replaceKey}::boolean
                THEN EXCLUDED.api_key_hint ELSE agent_settings.api_key_hint END,
              updated_at = now()
            RETURNING user_id, model, api_key_ciphertext, api_key_iv, api_key_hint, updated_at`) as AgentSettingsRow[],
      );
      const [row] = rows;
      if (!row) throw new Error("Upsert returned no row");
      return toAgentSettings(row);
    },

    async clearAgentApiKey(userId) {
      await sql`
        UPDATE agent_settings
        SET api_key_ciphertext = NULL, api_key_iv = NULL, api_key_hint = NULL, updated_at = now()
        WHERE user_id = ${userId}`;
    },

    async close() {
      await sql.close();
    },
  };
}

/**
 * Service configuration from environment variables. There are no defaults in
 * code: `bun run dev` / `start` load `.env.example`, then `.env` on top.
 */

/** Connection settings for the data-wizard database (Bun.sql options). */
export interface DatabaseConfig {
  hostname: string;
  port: number;
  username: string;
  password: string;
  database: string;
}

/** Resolved service configuration. */
export interface ServiceConfig {
  /** Bind address. */
  host: string;
  /** Listen port. */
  port: number;
  /** Browser origin allowed by CORS (the React app). */
  corsOrigin: string;
  database: DatabaseConfig;
  /** AES-256 key (32 bytes) that encrypts saved agent API keys. */
  agentSettingsEncryptionKey: Uint8Array;
}

/** Raised when a required environment variable is missing or invalid. */
export class EnvConfigError extends Error {
  /**
   * @param name - Variable name.
   * @param problem - What is wrong with it.
   */
  constructor(name: string, problem: string) {
    super(`${name} ${problem}. Set it in .env (see .env.example).`);
    this.name = "EnvConfigError";
  }
}

/** Environment lookup, e.g. `process.env`. */
export type Env = Record<string, string | undefined>;

/**
 * Returns a required, non-empty value.
 * @param env - Environment.
 * @param name - Variable name.
 * @throws {EnvConfigError} When missing or empty.
 */
function requireValue(env: Env, name: string): string {
  const value = env[name];
  if (value === undefined || value.trim() === "") throw new EnvConfigError(name, "is not set");
  return value;
}

/**
 * Returns a required TCP port number.
 * @param env - Environment.
 * @param name - Variable name.
 * @throws {EnvConfigError} When missing or not an integer from 1 to 65535.
 */
function requirePort(env: Env, name: string): number {
  const port = Number(requireValue(env, name));
  if (!Number.isInteger(port) || port < 1 || port > 65535) {
    throw new EnvConfigError(name, "must be a port number between 1 and 65535");
  }
  return port;
}

/**
 * Returns a required base64-encoded 32-byte key.
 * @param env - Environment.
 * @param name - Variable name.
 * @throws {EnvConfigError} When missing, not base64, or not 32 bytes.
 */
function requireEncryptionKey(env: Env, name: string): Uint8Array {
  const text = requireValue(env, name).trim();
  const problem = "must be 32 bytes, base64-encoded";
  if (!/^[A-Za-z0-9+/]+={0,2}$/.test(text)) throw new EnvConfigError(name, problem);
  const bytes = new Uint8Array(Buffer.from(text, "base64"));
  if (bytes.length !== 32) throw new EnvConfigError(name, problem);
  return bytes;
}

/**
 * Reads the service configuration.
 * @param env - Environment to read, normally `process.env`.
 * @throws {EnvConfigError} When a variable is missing or invalid.
 */
export function loadConfig(env: Env): ServiceConfig {
  return {
    host: requireValue(env, "USERS_HOST"),
    port: requirePort(env, "USERS_PORT"),
    corsOrigin: requireValue(env, "CORS_ORIGIN"),
    database: {
      hostname: requireValue(env, "DB_HOST"),
      port: requirePort(env, "DB_PORT"),
      username: requireValue(env, "DB_USER"),
      password: requireValue(env, "DB_PASSWORD"),
      database: requireValue(env, "DB_NAME"),
    },
    agentSettingsEncryptionKey: requireEncryptionKey(env, "AGENT_SETTINGS_ENCRYPTION_KEY"),
  };
}

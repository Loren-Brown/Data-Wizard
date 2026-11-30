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

/** Limits for one evaluation. */
export interface EvaluationLimits {
  /** Total time allowed for one check (agent conversation included). */
  timeoutMs: number;
  /** How many times a malformed agent reply is sent back to be fixed. */
  fixAttempts: number;
  /** Most columns one table check may cover. */
  maxColumns: number;
  /** Sample rows fetched once per check and sent to the agent. */
  sampleRows: number;
  /** Most columns per agent session; wider checks are split into batches. */
  batchColumns: number;
  /** Most agent sessions running at once for one check. */
  concurrency: number;
  /** Longest sample or top value sent to the agent (longer text is cut). */
  sampleValueChars: number;
}

/** Resolved service configuration. */
export interface ServiceConfig {
  host: string;
  port: number;
  /** Browser origin allowed by CORS (the React app). */
  corsOrigin: string;
  usersServiceUrl: string;
  warehouseServiceUrl: string;
  agentServiceUrl: string;
  /** Timeout for ordinary upstream calls (not the agent conversation). */
  upstreamTimeoutMs: number;
  evaluation: EvaluationLimits;
  database: DatabaseConfig;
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
  return value.trim();
}

/**
 * Returns a required integer within a range.
 * @param env - Environment.
 * @param name - Variable name.
 * @param min - Smallest allowed value.
 * @param max - Largest allowed value.
 * @throws {EnvConfigError} When missing, not an integer, or out of range.
 */
function requireInteger(env: Env, name: string, min: number, max: number): number {
  const value = Number(requireValue(env, name));
  if (!Number.isInteger(value) || value < min || value > max) {
    throw new EnvConfigError(name, `must be a whole number between ${String(min)} and ${String(max)}`);
  }
  return value;
}

/**
 * Returns a required http(s) URL without a trailing slash.
 * @param env - Environment.
 * @param name - Variable name.
 * @throws {EnvConfigError} When missing or not an http(s) URL.
 */
function requireHttpUrl(env: Env, name: string): string {
  const value = requireValue(env, name);
  let url: URL;
  try {
    url = new URL(value);
  } catch {
    throw new EnvConfigError(name, "must be an http(s) URL");
  }
  if (url.protocol !== "http:" && url.protocol !== "https:") {
    throw new EnvConfigError(name, "must be an http(s) URL");
  }
  return value.replace(/\/+$/, "");
}

/**
 * Reads the service configuration.
 * @param env - Environment to read, normally `process.env`.
 * @throws {EnvConfigError} When a variable is missing or invalid.
 */
export function loadConfig(env: Env): ServiceConfig {
  return {
    host: requireValue(env, "DATA_QUALITY_HOST"),
    port: requireInteger(env, "DATA_QUALITY_PORT", 1, 65535),
    corsOrigin: requireValue(env, "CORS_ORIGIN"),
    usersServiceUrl: requireHttpUrl(env, "USERS_SERVICE_URL"),
    warehouseServiceUrl: requireHttpUrl(env, "WAREHOUSE_SERVICE_URL"),
    agentServiceUrl: requireHttpUrl(env, "AGENT_SERVICE_URL"),
    upstreamTimeoutMs: requireInteger(env, "UPSTREAM_TIMEOUT_MS", 1, 600_000),
    evaluation: {
      timeoutMs: requireInteger(env, "DQ_TIMEOUT_MS", 1, 3_600_000),
      fixAttempts: requireInteger(env, "DQ_FIX_ATTEMPTS", 0, 10),
      maxColumns: requireInteger(env, "DQ_MAX_COLUMNS", 1, 1000),
      sampleRows: requireInteger(env, "DQ_SAMPLE_ROWS", 1, 100),
      batchColumns: requireInteger(env, "DQ_BATCH_COLUMNS", 1, 40),
      concurrency: requireInteger(env, "DQ_CONCURRENCY", 1, 10),
      sampleValueChars: requireInteger(env, "DQ_SAMPLE_VALUE_CHARS", 10, 500),
    },
    database: {
      hostname: requireValue(env, "DB_HOST"),
      port: requireInteger(env, "DB_PORT", 1, 65535),
      username: requireValue(env, "DB_USER"),
      password: requireValue(env, "DB_PASSWORD"),
      database: requireValue(env, "DB_NAME"),
    },
  };
}

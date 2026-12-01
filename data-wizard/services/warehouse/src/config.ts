/**
 * Service configuration from environment variables. There are no defaults in
 * code: `bun run dev` / `start` load `.env.example`, then `.env` on top.
 */

/** Limits applied to every warehouse connection. */
export interface WarehouseLimits {
  /** How long to wait for a warehouse connection. */
  connectTimeoutMs: number;
  /** Longest a single warehouse query may run. */
  statementTimeoutMs: number;
}

/** Resolved service configuration. */
export interface ServiceConfig {
  /** Bind address. */
  host: string;
  /** Listen port. */
  port: number;
  /** Browser origin allowed by CORS (the React app). */
  corsOrigin: string;
  /** Base URL of the users service, e.g. `http://127.0.0.1:4001`. */
  usersServiceUrl: string;
  /** Base URL of the transform service (virtual tables), e.g. `http://127.0.0.1:4005`. */
  transformServiceUrl: string;
  /** Timeout for each users or transform service call. */
  upstreamTimeoutMs: number;
  warehouse: WarehouseLimits;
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
 * @param problem - Message used when the value is out of range or not an integer.
 * @throws {EnvConfigError} When missing or invalid.
 */
function requireInteger(env: Env, name: string, min: number, max: number, problem: string): number {
  const value = Number(requireValue(env, name));
  if (!Number.isInteger(value) || value < min || value > max) throw new EnvConfigError(name, problem);
  return value;
}

/**
 * Returns a required TCP port number.
 * @param env - Environment.
 * @param name - Variable name.
 */
function requirePort(env: Env, name: string): number {
  return requireInteger(env, name, 1, 65535, "must be a port number between 1 and 65535");
}

/**
 * Returns a required timeout in milliseconds (1 ms to 10 minutes).
 * @param env - Environment.
 * @param name - Variable name.
 */
function requireTimeout(env: Env, name: string): number {
  return requireInteger(env, name, 1, 600_000, "must be a whole number of milliseconds between 1 and 600000");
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
    host: requireValue(env, "WAREHOUSE_HOST"),
    port: requirePort(env, "WAREHOUSE_PORT"),
    corsOrigin: requireValue(env, "CORS_ORIGIN"),
    usersServiceUrl: requireHttpUrl(env, "USERS_SERVICE_URL"),
    transformServiceUrl: requireHttpUrl(env, "TRANSFORM_SERVICE_URL"),
    upstreamTimeoutMs: requireTimeout(env, "UPSTREAM_TIMEOUT_MS"),
    warehouse: {
      connectTimeoutMs: requireTimeout(env, "WAREHOUSE_CONNECT_TIMEOUT_MS"),
      statementTimeoutMs: requireTimeout(env, "WAREHOUSE_STATEMENT_TIMEOUT_MS"),
    },
  };
}

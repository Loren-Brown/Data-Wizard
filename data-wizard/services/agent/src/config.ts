/**
 * Service configuration from environment variables. There are no defaults in
 * code: `bun run dev` / `start` load `.env.example`, then `.env` on top.
 */

/** Limits for the agent's tools. */
export interface ToolLimits {
  /** Most rows `getData` returns. */
  queryRowLimit: number;
  /** Longest a `getData` query may run. */
  queryTimeoutMs: number;
  /** Most characters of tool output sent to the model. */
  toolOutputMaxChars: number;
}

/** Resolved service configuration. */
export interface ServiceConfig {
  /** Bind address. */
  host: string;
  /** Listen port. */
  port: number;
  /** Browser origin allowed by CORS and the WebSocket origin check (the React app). */
  corsOrigin: string;
  /** Base URL of the users service, e.g. `http://127.0.0.1:4001`. */
  usersServiceUrl: string;
  /** Base URL of the warehouse service, e.g. `http://127.0.0.1:4002`. */
  warehouseServiceUrl: string;
  /**
   * OpenAI-compatible Chat Completions base URL the agent's model calls go to.
   * OpenRouter by default (`https://openrouter.ai/api/v1`).
   */
  modelApiBaseUrl: string;
  /** Timeout for each upstream call (and for warehouse connections). */
  upstreamTimeoutMs: number;
  /** Most model turns per message (Gandolf). */
  maxTurns: number;
  /** Most model turns per message for Inspector sessions. */
  inspectorMaxTurns: number;
  /** Most model turns per message for transformer sessions. */
  transformerMaxTurns: number;
  /** Idle minutes before a session is removed. */
  sessionTtlMinutes: number;
  tools: ToolLimits;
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
    host: requireValue(env, "AGENT_HOST"),
    port: requireInteger(env, "AGENT_PORT", 1, 65535),
    corsOrigin: requireValue(env, "CORS_ORIGIN"),
    usersServiceUrl: requireHttpUrl(env, "USERS_SERVICE_URL"),
    warehouseServiceUrl: requireHttpUrl(env, "WAREHOUSE_SERVICE_URL"),
    modelApiBaseUrl: requireHttpUrl(env, "MODEL_API_BASE_URL"),
    upstreamTimeoutMs: requireInteger(env, "UPSTREAM_TIMEOUT_MS", 1, 600_000),
    maxTurns: requireInteger(env, "AGENT_MAX_TURNS", 1, 100),
    inspectorMaxTurns: requireInteger(env, "AGENT_INSPECTOR_MAX_TURNS", 1, 100),
    transformerMaxTurns: requireInteger(env, "AGENT_TRANSFORMER_MAX_TURNS", 1, 100),
    sessionTtlMinutes: requireInteger(env, "AGENT_SESSION_TTL_MINUTES", 1, 1440),
    tools: {
      queryRowLimit: requireInteger(env, "AGENT_QUERY_ROW_LIMIT", 1, 10_000),
      queryTimeoutMs: requireInteger(env, "AGENT_QUERY_TIMEOUT_MS", 1, 600_000),
      toolOutputMaxChars: requireInteger(env, "AGENT_TOOL_OUTPUT_MAX_CHARS", 100, 1_000_000),
    },
  };
}

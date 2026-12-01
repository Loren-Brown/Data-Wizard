/**
 * Browser-side configuration.
 *
 * Bun inlines `PUBLIC_*` environment variables into the bundle (see
 * `bunfig.toml` and the `build` script). There are no defaults in code:
 * `bun run dev` and `bun run build` load `.env.example`, then `.env` on top.
 *
 * A variable that is not set at build time stays as a `process.env` lookup,
 * which throws in the browser because `process` does not exist there, so
 * every read goes through {@link readEnv}.
 */
import { EnvConfigError, requireValue } from "./env-errors.ts";

/** Resolved app configuration. */
export interface AppConfig {
  /** Use in-memory mock services instead of real HTTP services. */
  useMockServices: boolean;
  /** Base URL of the User Service. */
  userServiceUrl: string;
  /** Base URL of the Warehouse Service. */
  warehouseServiceUrl: string;
  /** Base URL of the Agent Service. */
  agentServiceUrl: string;
  /** Base URL of the Data Quality Service. */
  dataQualityServiceUrl: string;
  /** Base URL of the transform service. */
  transformServiceUrl: string;
  /** Where repository files are browsed, e.g. `https://github.com/o/r/blob/main` (landing page links). */
  repositoryUrl: string;
}

/**
 * Reads an env var, returning `undefined` if it cannot be read.
 * The lookup must stay a literal `process.env.NAME` for Bun to inline it.
 * @param read - Function performing the `process.env.NAME` lookup.
 */
function readEnv(read: () => string | undefined): string | undefined {
  try {
    return read();
  } catch {
    return undefined;
  }
}

/**
 * Parses a required `"true"` / `"false"` variable.
 * @param name - Variable name, used in error messages.
 * @param value - Raw value.
 * @throws {EnvConfigError} When missing or not `true`/`false`.
 */
function requireBoolean(name: string, value: string | undefined): boolean {
  const raw = requireValue(name, value).trim().toLowerCase();
  if (raw === "true") return true;
  if (raw === "false") return false;
  throw new EnvConfigError(name, `must be "true" or "false" (got "${raw}")`);
}

/**
 * Reads configuration from the environment.
 * @returns The resolved configuration.
 * @throws {EnvConfigError} When a variable is missing or invalid.
 */
export function loadConfig(): AppConfig {
  return {
    useMockServices: requireBoolean(
      "PUBLIC_USE_MOCK_SERVICES",
      readEnv(() => process.env.PUBLIC_USE_MOCK_SERVICES),
    ),
    userServiceUrl: requireValue(
      "PUBLIC_USER_SERVICE_URL",
      readEnv(() => process.env.PUBLIC_USER_SERVICE_URL),
    ),
    warehouseServiceUrl: requireValue(
      "PUBLIC_WAREHOUSE_SERVICE_URL",
      readEnv(() => process.env.PUBLIC_WAREHOUSE_SERVICE_URL),
    ),
    agentServiceUrl: requireValue(
      "PUBLIC_AGENT_SERVICE_URL",
      readEnv(() => process.env.PUBLIC_AGENT_SERVICE_URL),
    ),
    dataQualityServiceUrl: requireValue(
      "PUBLIC_DATA_QUALITY_SERVICE_URL",
      readEnv(() => process.env.PUBLIC_DATA_QUALITY_SERVICE_URL),
    ),
    transformServiceUrl: requireValue(
      "PUBLIC_TRANSFORM_SERVICE_URL",
      readEnv(() => process.env.PUBLIC_TRANSFORM_SERVICE_URL),
    ),
    repositoryUrl: requireValue("PUBLIC_REPOSITORY_URL", readEnv(() => process.env.PUBLIC_REPOSITORY_URL)),
  };
}

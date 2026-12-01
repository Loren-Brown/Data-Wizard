/**
 * Client for the users service (`data-wizard/services/users`): warehouse
 * connections, and each user's agent model and decrypted OpenRouter key.
 */
import { HttpError } from "./http.ts";
import { ENVIRONMENTS, type AgentSecret, type Connection } from "./types.ts";
import { getJson, type FetchFn } from "./upstream.ts";

/** What the agent service needs from the users service. */
export interface UsersClient {
  /** True when the users service answers its health check. Never rejects. */
  ping(): Promise<boolean>;
  /**
   * Fetches one connection.
   * @returns The connection, or `null` when it does not exist.
   * @throws {HttpError} `502 users_service_unavailable`.
   */
  getConnection(connectionId: string): Promise<Connection | null>;
  /**
   * Fetches a user's model and decrypted key (internal `/secret` endpoint).
   * @returns The secret, or `null` when the user has no saved key.
   * @throws {HttpError} `409 agent_not_configured` when the saved key can't be read;
   *   `502 users_service_unavailable`.
   */
  getAgentSecret(userId: string): Promise<AgentSecret | null>;
}

/** Options for {@link createHttpUsersClient}. */
export interface HttpUsersClientOptions {
  /** Base URL without a trailing slash, e.g. `http://127.0.0.1:4001`. */
  baseUrl: string;
  /** Timeout for each call. */
  timeoutMs: number;
  /** `fetch` to use; tests inject a stub. Defaults to the global `fetch`. */
  fetchFn?: FetchFn;
}

/**
 * Builds the `502 users_service_unavailable` error.
 * @param detail - Short reason, safe to show to callers.
 */
function unavailable(detail: string): HttpError {
  return new HttpError(502, "users_service_unavailable", `Users service unavailable: ${detail}`);
}

/**
 * Type guard for a connection object from the users service.
 * @param value - Parsed JSON.
 */
function isConnection(value: unknown): value is Connection {
  if (typeof value !== "object" || value === null) return false;
  const record = value as Record<string, unknown>;
  return (
    typeof record.id === "string" &&
    typeof record.userId === "string" &&
    typeof record.name === "string" &&
    typeof record.address === "string" &&
    typeof record.environment === "string" &&
    (ENVIRONMENTS as readonly string[]).includes(record.environment)
  );
}

/**
 * Type guard for the `/secret` body.
 * @param value - Parsed JSON.
 */
function isSecret(value: unknown): value is AgentSecret {
  if (typeof value !== "object" || value === null) return false;
  const record = value as Record<string, unknown>;
  return typeof record.model === "string" && typeof record.apiKey === "string";
}

/**
 * Creates a `UsersClient` that calls the users service over HTTP.
 * @param options - Base URL, timeout, and optional `fetch`.
 */
export function createHttpUsersClient(options: HttpUsersClientOptions): UsersClient {
  const fetchFn: FetchFn = options.fetchFn ?? ((input, init) => fetch(input, init));

  /**
   * GETs a users service path.
   * @param path - Path starting with `/`, already URL-encoded.
   */
  const get = (path: string) =>
    getJson(fetchFn, `${options.baseUrl}${path}`, options.timeoutMs, () => unavailable("no response"));

  return {
    async ping() {
      try {
        return (await get("/users/health")).status === 200;
      } catch {
        return false;
      }
    },

    async getConnection(connectionId) {
      const { status, body } = await get(`/users/connection/${encodeURIComponent(connectionId)}`);
      if (status === 404) return null;
      if (status !== 200 || !isConnection(body)) throw unavailable(`unexpected response (${String(status)})`);
      return body;
    },

    async getAgentSecret(userId) {
      const { status, body } = await get(`/users/agent-settings/${encodeURIComponent(userId)}/secret`);
      if (status === 404) return null;
      if (status === 409) {
        throw new HttpError(
          409,
          "agent_not_configured",
          "Your saved Open Router key can't be read. Save it again in user settings → Open Router Key.",
        );
      }
      // The body is never put into the error: it holds the key.
      if (status !== 200 || !isSecret(body)) throw unavailable(`unexpected response (${String(status)})`);
      return { model: body.model, apiKey: body.apiKey };
    },
  };
}

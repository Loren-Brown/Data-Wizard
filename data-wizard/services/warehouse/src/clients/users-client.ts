/**
 * Client for the users service (`data-wizard/services/users`), the source of
 * each user's warehouse connections. Handlers depend on the `UsersClient`
 * interface; `createHttpUsersClient` is the real implementation.
 */
import { HttpError } from "../http.ts";
import { ENVIRONMENTS, type Connection } from "../types.ts";

/** What the warehouse service needs from the users service. */
export interface UsersClient {
  /** True when the users service answers its health check. Never rejects. */
  ping(): Promise<boolean>;
  /**
   * Lists a user's connections.
   * @returns The connections, or `null` when the user does not exist.
   * @throws {HttpError} `502 users_service_unavailable`.
   */
  listConnections(userId: string): Promise<Connection[] | null>;
  /**
   * Fetches one connection.
   * @returns The connection, or `null` when it does not exist.
   * @throws {HttpError} `502 users_service_unavailable`.
   */
  getConnection(connectionId: string): Promise<Connection | null>;
}

/** Options for {@link createHttpUsersClient}. */
export interface HttpUsersClientOptions {
  /** Base URL without a trailing slash, e.g. `http://127.0.0.1:4001`. */
  baseUrl: string;
  /** Timeout for each call. */
  timeoutMs: number;
  /** `fetch` to use; tests inject a stub. Defaults to the global `fetch`. */
  fetchFn?: (input: string, init?: RequestInit) => Promise<Response>;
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
 * Creates a `UsersClient` that calls the users service over HTTP.
 * @param options - Base URL, timeout, and optional `fetch`.
 */
export function createHttpUsersClient(options: HttpUsersClientOptions): UsersClient {
  const fetchFn = options.fetchFn ?? ((input: string, init?: RequestInit) => fetch(input, init));

  /**
   * GETs a users service path.
   * @param path - Path starting with `/`, already URL-encoded.
   * @returns The status and parsed JSON body (`null` when empty or not JSON).
   * @throws {HttpError} `502` when the service cannot be reached in time.
   */
  async function get(path: string): Promise<{ status: number; body: unknown }> {
    let response: Response;
    try {
      response = await fetchFn(`${options.baseUrl}${path}`, { signal: AbortSignal.timeout(options.timeoutMs) });
    } catch {
      throw unavailable("no response");
    }
    const text = await response.text();
    let body: unknown;
    try {
      body = text === "" ? null : (JSON.parse(text) as unknown);
    } catch {
      body = null;
    }
    return { status: response.status, body };
  }

  return {
    async ping() {
      try {
        return (await get("/users/health")).status === 200;
      } catch {
        return false;
      }
    },

    async listConnections(userId) {
      const { status, body } = await get(`/users/connections/${encodeURIComponent(userId)}`);
      if (status === 404) return null;
      const connections = (body as { connections?: unknown } | null)?.connections;
      if (status !== 200 || !Array.isArray(connections) || !connections.every(isConnection)) {
        throw unavailable(`unexpected response (${String(status)})`);
      }
      return connections;
    },

    async getConnection(connectionId) {
      const { status, body } = await get(`/users/connection/${encodeURIComponent(connectionId)}`);
      if (status === 404) return null;
      if (status !== 200 || !isConnection(body)) throw unavailable(`unexpected response (${String(status)})`);
      return body;
    },
  };
}

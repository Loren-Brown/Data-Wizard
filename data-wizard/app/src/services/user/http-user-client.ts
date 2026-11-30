/**
 * UserClient that calls the users service over HTTP
 * (`data-wizard/services/users`, contract in its `openapi.yaml`).
 */
import type {
  AgentSettings,
  AgentSettingsUpdate,
  Connection,
  ConnectionCreate,
  ConnectionFields,
  Preferences,
  UserServiceHealth,
  User,
  UserClient,
  UserPreferences,
} from "./types.ts";

/** Raised for any failed call except the "not found" cases a method maps to `null`. */
export class UserServiceError extends Error {
  /**
   * @param status - HTTP status, or `0` when the service could not be reached.
   * @param code - The service's error code (e.g. `validation_failed`), or `network_error`.
   * @param message - Human-readable message.
   * @param field - For validation errors, the field that failed.
   */
  constructor(
    readonly status: number,
    readonly code: string,
    message: string,
    readonly field?: string,
  ) {
    super(message);
    this.name = "UserServiceError";
  }
}

/** The `fetch` signature this client needs (injectable for tests). */
export type FetchLike = (input: string, init?: RequestInit) => Promise<Response>;

/** A completed HTTP exchange. */
interface Reply {
  status: number;
  body: unknown;
}

/** Error body shape returned by the service. */
interface ErrorBody {
  error?: { code?: string; message?: string; field?: string };
}

/**
 * Creates the HTTP UserClient.
 * @param baseUrl - Users service base URL, e.g. `http://localhost:4001`.
 * @param fetchImpl - Fetch implementation; defaults to the global `fetch`.
 */
export function createHttpUserClient(baseUrl: string, fetchImpl: FetchLike = fetch): UserClient {
  const base = baseUrl.replace(/\/+$/, "");

  /**
   * Sends a request and parses the JSON reply.
   * @param method - HTTP method.
   * @param path - Path under the base URL.
   * @param body - Value to send as JSON.
   * @throws {UserServiceError} `network_error` when the service is unreachable.
   */
  async function send(method: string, path: string, body?: unknown): Promise<Reply> {
    const init: RequestInit = { method };
    if (body !== undefined) {
      init.body = JSON.stringify(body);
      init.headers = { "Content-Type": "application/json" };
    }
    let response: Response;
    try {
      response = await fetchImpl(`${base}${path}`, init);
    } catch (error) {
      throw new UserServiceError(0, "network_error", `Users service unreachable: ${String(error)}`);
    }
    const text = await response.text();
    let parsed: unknown = null;
    if (text !== "") {
      try {
        parsed = JSON.parse(text) as unknown;
      } catch {
        parsed = null;
      }
    }
    return { status: response.status, body: parsed };
  }

  /**
   * Converts an error reply into a UserServiceError.
   * @param reply - The failed reply.
   */
  function toError(reply: Reply): UserServiceError {
    const error = (reply.body as ErrorBody | null)?.error;
    return new UserServiceError(
      reply.status,
      error?.code ?? "unexpected_status",
      error?.message ?? `Users service returned ${String(reply.status)}`,
      error?.field,
    );
  }

  /**
   * Returns the reply body when the status is expected, otherwise throws.
   * @param reply - The reply.
   * @param ok - Expected success status.
   */
  function expectStatus(reply: Reply, ok: number): unknown {
    if (reply.status !== ok) throw toError(reply);
    return reply.body;
  }

  const userPath = (userId: string): string => encodeURIComponent(userId);

  return {
    async checkHealth(): Promise<UserServiceHealth> {
      try {
        const reply = await send("GET", "/users/health");
        const health = reply.body as Partial<UserServiceHealth> | null;
        if ((reply.status === 200 || reply.status === 503) && health?.status && health.database) {
          return { status: health.status, database: health.database };
        }
      } catch {
        // Unreachable: fall through to "unavailable".
      }
      return { status: "unavailable", database: "unknown" };
    },

    async findByEmail(email) {
      const reply = await send("GET", `/users/user/${encodeURIComponent(email.trim())}`);
      if (reply.status === 404) return null;
      return expectStatus(reply, 200) as User;
    },

    async getPreferences(userId) {
      return expectStatus(await send("GET", `/users/app-preferences/${userPath(userId)}`), 200) as Preferences;
    },

    async updatePreferences(userId, update: Partial<UserPreferences>) {
      const reply = await send("POST", `/users/app-preferences/${userPath(userId)}`, update);
      return expectStatus(reply, 200) as Preferences;
    },

    async listConnections(userId) {
      const reply = await send("GET", `/users/connections/${userPath(userId)}`);
      return (expectStatus(reply, 200) as { connections: Connection[] }).connections;
    },

    async getConnection(id) {
      const reply = await send("GET", `/users/connection/${userPath(id)}`);
      if (reply.status === 404) return null;
      return expectStatus(reply, 200) as Connection;
    },

    async createConnection(input: ConnectionCreate) {
      return expectStatus(await send("POST", "/users/connection", input), 201) as Connection;
    },

    async updateConnection(id, fields: ConnectionFields) {
      const reply = await send("PUT", `/users/connection/${userPath(id)}`, fields);
      if (reply.status === 404) return null;
      return expectStatus(reply, 200) as Connection;
    },

    async deleteConnection(id) {
      const reply = await send("DELETE", `/users/connection/${userPath(id)}`);
      if (reply.status === 404) return false;
      expectStatus(reply, 204);
      return true;
    },

    async getAgentSettings(userId) {
      return expectStatus(await send("GET", `/users/agent-settings/${userPath(userId)}`), 200) as AgentSettings;
    },

    async saveAgentSettings(userId, update: AgentSettingsUpdate) {
      // A blank key means "keep the saved key", so it is left out of the body.
      const apiKey = update.apiKey?.trim() ?? "";
      const body = apiKey === "" ? { model: update.model } : { model: update.model, apiKey };
      const reply = await send("PUT", `/users/agent-settings/${userPath(userId)}`, body);
      return expectStatus(reply, 200) as AgentSettings;
    },

    async removeAgentApiKey(userId) {
      expectStatus(await send("DELETE", `/users/agent-settings/${userPath(userId)}/api-key`), 204);
    },
  };
}

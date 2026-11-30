/**
 * Creates and ends chat sessions: checks the connection and the user's
 * saved key, opens the agent's MCP client to the session's tool server, and
 * on the way out stops any run, closes the socket, and closes the MCP client.
 */
import { MCPServerStreamableHttp, MemorySession } from "@openai/agents";
import { HttpError, notFound } from "./http.ts";
import { INTERNAL_TOKEN_HEADER, MCP_SERVER_NAME } from "./mcp/server.ts";
import type { ToolContext } from "./mcp/tools.ts";
import type { AgentSession, SessionStore } from "./session-store.ts";
import type { SqlRunner } from "./sql-runner.ts";
import type { UsersClient } from "./users-client.ts";
import type { OutputSchema, Persona } from "./types.ts";
import type { WarehouseClient } from "./warehouse-client.ts";

/** WebSocket close code sent when a session is deleted or expires. */
export const CLOSE_SESSION_ENDED = 4001;

/** What the session service needs. */
export interface SessionServiceDeps {
  users: UsersClient;
  warehouse: WarehouseClient;
  sql: SqlRunner;
  store: SessionStore;
  /** Most characters of tool output sent to the model. */
  toolOutputMaxChars: number;
  /** Token the agent's MCP client sends to the internal MCP endpoint. */
  internalToken: string;
  /** This service's own base URL, e.g. `http://127.0.0.1:4003` (known once it listens). */
  selfUrl: () => string;
  now: () => number;
}

/** Session lifecycle and tool wiring. */
export interface SessionService {
  /**
   * Creates a session for a warehouse connection.
   * @throws {HttpError} `404` unknown connection, `422` not Postgres,
   *   `409 agent_not_configured` no saved key, `502` users service down.
   * @param warehouseConnectionId - Connection UUID.
   * @param persona - Agent persona (default `gandolf`).
   * @param outputSchema - Inspector structured-output schema (default none).
   */
  create(warehouseConnectionId: string, persona?: Persona, outputSchema?: OutputSchema | null): Promise<AgentSession>;
  /** Stops the session's run, closes its socket and MCP client. The session must already be out of the store. */
  end(session: AgentSession, reason: string): Promise<void>;
  /** Returns the tool context bound to a session's warehouse. */
  toolContext(session: AgentSession): ToolContext;
}

/**
 * True for addresses the agent can query (Postgres URIs).
 * @param address - Connection address.
 */
function isPostgres(address: string): boolean {
  return /^postgres(ql)?:\/\//i.test(address.trim());
}

/**
 * Creates the session service.
 * @param deps - Clients, store, limits, token, and clock.
 */
export function createSessionService(deps: SessionServiceDeps): SessionService {
  return {
    async create(warehouseConnectionId, persona = "gandolf", outputSchema = null) {
      const connection = await deps.users.getConnection(warehouseConnectionId);
      if (!connection) throw notFound("Warehouse connection");
      if (!isPostgres(connection.address)) {
        throw new HttpError(422, "warehouse_not_supported", "Only Postgres warehouses are supported");
      }
      const secret = await deps.users.getAgentSecret(connection.userId);
      if (!secret) {
        throw new HttpError(409, "agent_not_configured", "Save an API key and model in user settings first");
      }

      const id = crypto.randomUUID();
      const now = deps.now();
      const session: AgentSession = {
        id,
        userId: connection.userId,
        connection,
        persona,
        outputSchema,
        model: secret.model,
        createdAt: now,
        lastUsedAt: now,
        history: new MemorySession(),
        mcp: new MCPServerStreamableHttp({
          name: MCP_SERVER_NAME,
          url: `${deps.selfUrl()}/agent/mcp/${id}`,
          requestInit: { headers: { [INTERNAL_TOKEN_HEADER]: deps.internalToken } },
          cacheToolsList: true,
        }),
        description: null,
        run: null,
        socket: null,
      };
      // Added before connecting: the MCP handshake calls back into this
      // service, which looks the session up.
      deps.store.add(session);
      try {
        await session.mcp.connect();
      } catch (error) {
        deps.store.remove(id);
        throw error;
      }
      return session;
    },

    async end(session, reason) {
      session.run?.controller.abort();
      session.socket?.close(CLOSE_SESSION_ENDED, reason);
      session.socket = null;
      try {
        await session.mcp.close();
      } catch {
        // Already closed or never connected: nothing to release.
      }
    },

    toolContext(session) {
      return {
        address: session.connection.address,
        // The description is cached per session; a failed load is retried next time.
        loadDescription: () => {
          session.description ??= deps.warehouse.describe(session.connection.id).catch((error: unknown) => {
            session.description = null;
            throw error;
          });
          return session.description;
        },
        sql: deps.sql,
        maxChars: deps.toolOutputMaxChars,
      };
    },
  };
}

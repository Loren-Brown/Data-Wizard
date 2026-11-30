/** Shared handler types. */
import type { Server } from "bun";
import type { SocketData } from "../chat/socket.ts";
import type { McpEndpoint } from "../mcp/server.ts";
import type { SessionService } from "../session-service.ts";
import type { SessionStore } from "../session-store.ts";
import type { UsersClient } from "../users-client.ts";
import type { WarehouseClient } from "../warehouse-client.ts";

/** What a handler receives. */
export interface HandlerContext {
  /** Decoded path parameters, e.g. `{ sessionId }`. */
  params: Record<string, string>;
  request: Request;
  /** The Bun server, for WebSocket upgrades. */
  server: Server<SocketData>;
  users: UsersClient;
  warehouse: WarehouseClient;
  store: SessionStore;
  sessions: SessionService;
  mcp: McpEndpoint;
  /** Browser origin allowed by CORS and the WebSocket origin check. */
  corsOrigin: string;
}

/**
 * What a handler returns: a status and JSON body the router serializes, a
 * ready-made Response (the MCP endpoint), or `"upgraded"` after a WebSocket
 * upgrade (Bun then expects no response).
 */
export type HandlerResult = { status: number; body?: unknown } | Response | "upgraded";

/** A route handler. Throw an HttpError to return an error response. */
export type Handler = (context: HandlerContext) => Promise<HandlerResult>;

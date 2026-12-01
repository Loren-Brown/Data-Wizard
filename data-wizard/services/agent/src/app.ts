/**
 * The agent service as Bun.serve handlers: the REST route table, the chat
 * WebSocket handlers, the internal MCP endpoint, and session housekeeping.
 * `server.ts` wires it to real clients; tests wire it to fakes.
 */
import type { Server, WebSocketHandler } from "bun";
import type { ModelProviderFactory } from "./agent/model-provider.ts";
import { createChatSocketHandlers, type SocketData } from "./chat/socket.ts";
import { getHealth } from "./handlers/health.ts";
import * as session from "./handlers/session.ts";
import type { Handler } from "./handlers/types.ts";
import { corsHeaders, errorBody, HttpError, respond } from "./http.ts";
import { createMcpEndpoint } from "./mcp/server.ts";
import { createSessionService } from "./session-service.ts";
import { createSessionStore, type SessionStore } from "./session-store.ts";
import type { SqlRunner } from "./sql-runner.ts";
import type { UsersClient } from "./users-client.ts";
import type { WarehouseClient } from "./warehouse-client.ts";

/** HTTP methods used by the routes. */
export type HttpMethod = "GET" | "POST" | "DELETE";

/** One route. `path` uses OpenAPI template syntax. */
export interface Route {
  method: HttpMethod;
  path: string;
  handler: Handler;
}

/** Every route, matching `openapi.yaml` (checked by tests/unit/openapi.test.ts). */
export const ROUTES: readonly Route[] = [
  { method: "GET", path: "/agent/health", handler: getHealth },
  { method: "POST", path: "/agent/session", handler: session.createSession },
  { method: "GET", path: "/agent/session/{sessionId}/messages", handler: session.getMessages },
  { method: "GET", path: "/agent/session/{sessionId}/socket", handler: session.openSocket },
  { method: "DELETE", path: "/agent/session/{sessionId}", handler: session.deleteSession },
  // Internal MCP Streamable HTTP endpoint (POST messages; GET and DELETE per the transport).
  { method: "POST", path: "/agent/mcp/{sessionId}", handler: session.handleMcp },
  { method: "GET", path: "/agent/mcp/{sessionId}", handler: session.handleMcp },
  { method: "DELETE", path: "/agent/mcp/{sessionId}", handler: session.handleMcp },
];

/** Options for {@link createApp}. */
export interface AppOptions {
  users: UsersClient;
  warehouse: WarehouseClient;
  sql: SqlRunner;
  /** Builds a model provider for one user's key (OpenRouter in production, scripted in tests). */
  modelProviderFor: ModelProviderFactory;
  /** Browser origin allowed by CORS and the WebSocket origin check. */
  corsOrigin: string;
  maxTurns: number;
  /** Most model turns per message for Inspector sessions. */
  inspectorMaxTurns: number;
  /** Most model turns per message for transformer sessions. */
  transformerMaxTurns: number;
  sessionTtlMinutes: number;
  toolOutputMaxChars: number;
  /** Random token for the internal MCP endpoint. */
  internalToken: string;
  /** This service's own base URL; known once it listens. */
  selfUrl: () => string;
  /** Current time; tests inject a fake clock. Defaults to `Date.now`. */
  now?: () => number;
  /** Called with unexpected errors. Defaults to `console.error`. */
  onError?: (error: unknown) => void;
}

/** The service: Bun.serve handlers plus housekeeping. */
export interface App {
  /** Bun.serve `fetch`: returns `undefined` after a WebSocket upgrade. */
  fetch: (request: Request, server: Server<SocketData>) => Promise<Response | undefined>;
  /** Bun.serve `websocket` handlers. */
  websocket: WebSocketHandler<SocketData>;
  routes: readonly Route[];
  store: SessionStore;
  /** Ends every session idle longer than the TTL. */
  removeExpiredSessions: () => Promise<void>;
  /** Ends every session and closes the MCP endpoint (shutdown). */
  close: () => Promise<void>;
}

/** A route whose path matched a request. */
interface PathMatch {
  route: Route;
  params: Record<string, string>;
  /** Number of literal (non-parameter) segments; higher is more specific. */
  literals: number;
}

/**
 * Matches a request path against a route template.
 * @param template - e.g. `/agent/session/{sessionId}/messages`.
 * @param pathname - Raw request path.
 * @returns Decoded parameters and the literal-segment count, or `null`.
 */
function matchPath(template: string, pathname: string): { params: Record<string, string>; literals: number } | null {
  const expected = template.split("/");
  const actual = pathname.split("/");
  if (expected.length !== actual.length) return null;
  const params: Record<string, string> = {};
  let literals = 0;
  for (const [index, part] of expected.entries()) {
    const value = actual[index] ?? "";
    const name = /^\{(\w+)\}$/.exec(part)?.[1];
    if (name === undefined) {
      if (part !== value) return null;
      literals += 1;
      continue;
    }
    if (value === "") return null;
    try {
      params[name] = decodeURIComponent(value);
    } catch {
      params[name] = value;
    }
  }
  return { params, literals };
}

/**
 * Finds the most specific routes for a path (literal segments win over parameters).
 * @param pathname - Raw request path.
 */
function findRoutes(pathname: string): PathMatch[] {
  const matches = ROUTES.flatMap((route) => {
    const match = matchPath(route.path, pathname);
    return match ? [{ route, ...match }] : [];
  });
  const best = Math.max(...matches.map((match) => match.literals));
  return matches.filter((match) => match.literals === best);
}

/**
 * Builds the agent service.
 * @param options - Clients, model providers, limits, token, and clock.
 */
export function createApp(options: AppOptions): App {
  const cors = corsHeaders(options.corsOrigin);
  const now = options.now ?? Date.now;
  const logError =
    options.onError ??
    ((error: unknown) => {
      console.error("Unhandled error:", error);
    });

  const store = createSessionStore({ ttlMinutes: options.sessionTtlMinutes, now });
  const sessions = createSessionService({
    users: options.users,
    warehouse: options.warehouse,
    sql: options.sql,
    store,
    toolOutputMaxChars: options.toolOutputMaxChars,
    internalToken: options.internalToken,
    selfUrl: options.selfUrl,
    now,
  });
  const mcp = createMcpEndpoint({
    internalToken: options.internalToken,
    contextFor: (id) => {
      const found = store.get(id);
      return found ? sessions.toolContext(found) : undefined;
    },
    cors,
  });
  const websocket = createChatSocketHandlers(store, {
    users: options.users,
    modelProviderFor: options.modelProviderFor,
    maxTurns: options.maxTurns,
    inspectorMaxTurns: options.inspectorMaxTurns,
    transformerMaxTurns: options.transformerMaxTurns,
    logError,
  });

  /**
   * Routes one request. Order: find the most specific matching routes;
   * answer CORS preflight; pick the route for the method (or 405); run it.
   * @param request - Incoming request.
   * @param server - The Bun server (for WebSocket upgrades).
   */
  async function fetch(request: Request, server: Server<SocketData>): Promise<Response | undefined> {
    const { pathname } = new URL(request.url);
    try {
      const matches = findRoutes(pathname);
      if (matches.length === 0) throw new HttpError(404, "not_found", `No route for ${pathname}`);

      if (request.method === "OPTIONS") return respond(204, null, cors);

      const match = matches.find(({ route }) => route.method === request.method);
      if (!match) {
        const allow = matches.map(({ route }) => route.method).join(", ");
        return respond(405, errorBody(new HttpError(405, "method_not_allowed", `Use ${allow}`)), {
          ...cors,
          Allow: allow,
        });
      }

      const result = await match.route.handler({
        params: match.params,
        request,
        server,
        users: options.users,
        warehouse: options.warehouse,
        store,
        sessions,
        mcp,
        corsOrigin: options.corsOrigin,
      });
      if (result === "upgraded") return undefined;
      if (result instanceof Response) return result;
      return respond(result.status, result.body, cors);
    } catch (error) {
      if (error instanceof HttpError) return respond(error.status, errorBody(error), cors);
      logError(error);
      return respond(500, errorBody(new HttpError(500, "internal_error", "Internal server error")), cors);
    }
  }

  return {
    fetch,
    websocket,
    routes: ROUTES,
    store,
    async removeExpiredSessions() {
      await Promise.all(store.removeExpired().map((expired) => sessions.end(expired, "Session expired")));
    },
    async close() {
      await Promise.all(store.removeAll().map((ended) => sessions.end(ended, "Service shutting down")));
      await mcp.close();
    },
  };
}

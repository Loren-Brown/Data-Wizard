/**
 * Session endpoints:
 *   POST   /agent/session                        create a session
 *   GET    /agent/session/{sessionId}/messages   chat history
 *   GET    /agent/session/{sessionId}/socket     WebSocket chat (upgrade)
 *   DELETE /agent/session/{sessionId}            end a session
 */
import { toChatMessages } from "../history.ts";
import { HttpError, notFound, readJson } from "../http.ts";
import type { AgentSession, SessionStore } from "../session-store.ts";
import type { SessionInfo } from "../types.ts";
import { parseSessionCreate, requireUuidParam } from "../validation.ts";
import type { Handler } from "./types.ts";

/**
 * Validates the sessionId parameter and finds the session.
 * @param params - Path parameters.
 * @param store - Session store.
 * @throws {HttpError} `400` bad id, `404` unknown session.
 */
function requireSession(params: Record<string, string>, store: SessionStore): AgentSession {
  const session = store.get(requireUuidParam(params.sessionId, "sessionId"));
  if (!session) throw notFound("Session");
  return session;
}

/** Creates a session for a warehouse connection. */
export const createSession: Handler = async ({ request, sessions }) => {
  const { warehouseConnectionId, persona, outputSchema } = parseSessionCreate(await readJson(request));
  const session = await sessions.create(warehouseConnectionId, persona, outputSchema);
  const body: SessionInfo = {
    sessionId: session.id,
    warehouseConnectionId: session.connection.id,
    persona: session.persona,
    model: session.model,
    createdAt: new Date(session.createdAt).toISOString(),
  };
  return { status: 201, body };
};

/** Returns the session's chat history. */
export const getMessages: Handler = async ({ params, store }) => {
  const session = requireSession(params, store);
  store.touch(session);
  return { status: 200, body: { messages: toChatMessages(await session.history.getItems()) } };
};

/** Ends a session: stops its run, closes its socket and MCP client. */
export const deleteSession: Handler = async ({ params, store, sessions }) => {
  const session = requireSession(params, store);
  store.remove(session.id);
  await sessions.end(session, "Session deleted");
  return { status: 204 };
};

/**
 * Upgrades to the chat WebSocket. Browsers don't apply CORS to WebSockets,
 * so the Origin header is checked here; requests without one (CLI tools,
 * tests) are allowed, like the REST endpoints.
 */
export const openSocket: Handler = ({ params, request, server, store, corsOrigin }) => {
  const origin = request.headers.get("Origin");
  if (origin !== null && origin !== corsOrigin) {
    return Promise.reject(new HttpError(403, "forbidden_origin", `Origin ${origin} is not allowed`));
  }
  const session = requireSession(params, store);
  if (!server.upgrade(request, { data: { sessionId: session.id } })) {
    return Promise.reject(new HttpError(400, "validation_failed", "Expected a WebSocket upgrade request"));
  }
  return Promise.resolve("upgraded");
};

/** Internal MCP endpoint for the session's tools (token-checked by the endpoint). */
export const handleMcp: Handler = ({ params, request, mcp }) => mcp.handle(request, params.sessionId ?? "");

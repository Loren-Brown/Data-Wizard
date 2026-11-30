/**
 * In-memory chat sessions. A session ties one user's chat to one warehouse
 * connection. It holds no secret: the user's OpenRouter key is fetched from
 * the users service for each run. Sessions idle longer than the TTL are
 * removed by {@link SessionStore.removeExpired}; all are lost on restart.
 */
import type { MCPServer, Session as HistorySession } from "@openai/agents";
import type { Connection, OutputSchema, Persona, WarehouseDescription } from "./types.ts";

/** The open chat socket of a session (only what the session code uses). */
export interface ChatSocket {
  /** Sends one JSON frame. */
  sendFrame(frame: unknown): void;
  /** Closes the socket with a WebSocket close code and reason. */
  close(code: number, reason: string): void;
}

/** A run in progress. */
export interface ActiveRun {
  controller: AbortController;
  /** The socket that started the run; closing it aborts the run. */
  socket: ChatSocket;
}

/** One chat session. */
export interface AgentSession {
  id: string;
  userId: string;
  /** The session's warehouse connection (its address may hold credentials). */
  connection: Connection;
  /** Which agent answers: Gandolf (chat) or the Inspector (JSON, for services). */
  persona: Persona;
  /** Structured-output schema for Inspector replies, or `null` for plain text. */
  outputSchema: OutputSchema | null;
  /** Model saved when the session was created (each run re-reads it). */
  model: string;
  /** Epoch milliseconds. */
  createdAt: number;
  /** Epoch milliseconds of the last use. */
  lastUsedAt: number;
  /** Conversation history (the SDK's session memory). */
  history: HistorySession;
  /** The agent's MCP client connection to this session's tool server. */
  mcp: MCPServer;
  /** Cached warehouse description for `getTableSchema`. */
  description: Promise<WarehouseDescription> | null;
  run: ActiveRun | null;
  socket: ChatSocket | null;
}

/** Stores sessions by id. */
export interface SessionStore {
  add(session: AgentSession): void;
  /** Returns a session without counting it as used. */
  get(id: string): AgentSession | undefined;
  /** Marks a session as used now. */
  touch(session: AgentSession): void;
  /** Removes and returns a session. */
  remove(id: string): AgentSession | undefined;
  /** Removes and returns every session idle for longer than the TTL. */
  removeExpired(): AgentSession[];
  /** Removes and returns every session. */
  removeAll(): AgentSession[];
}

/** Options for {@link createSessionStore}. */
export interface SessionStoreOptions {
  /** Idle minutes before a session expires. */
  ttlMinutes: number;
  /** Current time in epoch milliseconds; tests inject a fake clock. */
  now: () => number;
}

/**
 * Creates an in-memory session store.
 * @param options - TTL and clock.
 */
export function createSessionStore(options: SessionStoreOptions): SessionStore {
  const sessions = new Map<string, AgentSession>();
  const ttlMs = options.ttlMinutes * 60_000;

  return {
    add(session) {
      sessions.set(session.id, session);
    },
    get(id) {
      return sessions.get(id);
    },
    touch(session) {
      session.lastUsedAt = options.now();
    },
    remove(id) {
      const session = sessions.get(id);
      sessions.delete(id);
      return session;
    },
    removeExpired() {
      const cutoff = options.now() - ttlMs;
      // A session with a run going is in use, whatever its last message time.
      const expired = [...sessions.values()].filter((s) => s.lastUsedAt < cutoff && s.run === null);
      for (const session of expired) sessions.delete(session.id);
      return expired;
    },
    removeAll() {
      const all = [...sessions.values()];
      sessions.clear();
      return all;
    },
  };
}

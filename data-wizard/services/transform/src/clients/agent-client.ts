/**
 * Client for the agent service's session and chat API. One conversation is
 * one transformer session: create it (`POST /agent/session` with
 * `persona: "transformer"` and a structured-output schema), open its chat
 * WebSocket, send messages and collect each reply until `done` (with the
 * run's usage, tool calls, and timing), then cancel anything running, close
 * the socket, and delete the session.
 */
import { HttpError } from "../http.ts";
import type { OutputSchema } from "../prompts/output-schema.ts";
import { getJson, type FetchFn } from "./upstream.ts";

/** Raised when the caller's signal aborts a conversation step. */
export class ConversationAbortedError extends Error {
  constructor() {
    super("The agent conversation was aborted");
    this.name = "ConversationAbortedError";
  }
}

/** Model usage for one reply, from the agent's `done` frame. */
export interface ReplyUsage {
  requests: number;
  inputTokens: number;
  outputTokens: number;
}

/** One reply and how it was produced. */
export interface AgentReply {
  /** The final output text. */
  text: string;
  /** Model usage, or `null` when the agent service didn't report it. */
  usage: ReplyUsage | null;
  /** Tool calls the agent made for this reply. */
  toolCalls: number;
  /** Milliseconds from sending the message to the first frame back. */
  firstFrameMs: number | null;
}

/** An open transformer conversation. */
export interface AgentConversation {
  /**
   * Sends one message and waits for the agent's final answer.
   * @param text - Message text.
   * @param signal - Aborts the wait (a `cancel` is sent to the agent).
   * @returns The final output with its usage, tool calls, and timing.
   * @throws {HttpError} `409 agent_not_configured`, `502` for agent errors or a closed socket.
   * @throws {ConversationAbortedError} When the signal aborts.
   */
  send(text: string, signal: AbortSignal): Promise<AgentReply>;
  /** Cancels any running answer, closes the socket, and deletes the session. Never rejects. */
  close(): Promise<void>;
}

/** What the data quality service needs from the agent service. */
export interface AgentClient {
  /** True when the agent service answers its health check. Never rejects. */
  ping(): Promise<boolean>;
  /**
   * Opens a transformer conversation for a warehouse connection.
   * @param warehouseConnectionId - Connection to evaluate (its owner's key and model are used).
   * @param signal - Aborts the setup.
   * @param outputSchema - Structured-output schema for the transformer's replies (optional).
   * @throws {HttpError} `409 agent_not_configured`, `404`, `422`, or `502 agent_service_unavailable`.
   * @throws {ConversationAbortedError} When the signal aborts.
   */
  startConversation(warehouseConnectionId: string, signal: AbortSignal, outputSchema?: OutputSchema): Promise<AgentConversation>;
}

/** Options for {@link createHttpAgentClient}. */
export interface HttpAgentClientOptions {
  /** Base URL without a trailing slash, e.g. `http://127.0.0.1:4003`. */
  baseUrl: string;
  /** Timeout for ordinary calls (session create and delete, health). */
  timeoutMs: number;
  /** `fetch` to use; tests may inject a stub. */
  fetchFn?: FetchFn;
}

/** Server frames this client reads (see the agent service's protocol). */
interface Frame {
  type: string;
  text?: string;
  finalOutput?: string;
  usage?: unknown;
  error?: string;
  message?: string;
}

/**
 * Builds the `502 agent_service_unavailable` error.
 * @param detail - Short reason.
 */
function unavailable(detail: string): HttpError {
  return new HttpError(502, "agent_service_unavailable", `Agent service unavailable: ${detail}`);
}

/**
 * Reads `error.message` from an error body.
 * @param body - Parsed JSON.
 */
function errorMessage(body: unknown): string | undefined {
  const message = (body as { error?: { message?: unknown } } | null)?.error?.message;
  return typeof message === "string" ? message : undefined;
}

/**
 * Maps an agent `error` frame to an HttpError.
 * @param frame - The error frame.
 */
function frameError(frame: Frame): HttpError {
  const message = frame.message ?? "The agent failed";
  if (frame.error === "agent_not_configured") return new HttpError(409, "agent_not_configured", message);
  return new HttpError(502, "agent_error", `Agent error (${frame.error ?? "unknown"}): ${message}`);
}

/**
 * Reads a `done` frame's usage, or `null` when it is missing or malformed.
 * @param usage - The frame's `usage` field.
 */
function readUsage(usage: unknown): ReplyUsage | null {
  const record = usage as Partial<Record<keyof ReplyUsage, unknown>> | null | undefined;
  const { requests, inputTokens, outputTokens } = record ?? {};
  if (typeof requests !== "number" || typeof inputTokens !== "number" || typeof outputTokens !== "number") return null;
  return { requests, inputTokens, outputTokens };
}

/**
 * Creates the agent service client.
 * @param options - Base URL, timeout, optional fetch.
 */
export function createHttpAgentClient(options: HttpAgentClientOptions): AgentClient {
  const fetchFn: FetchFn = options.fetchFn ?? ((input, init) => fetch(input, init));
  const base = options.baseUrl;

  /**
   * Creates a transformer session.
   * @param warehouseConnectionId - Connection.
   * @param signal - Abort signal.
   * @param outputSchema - Structured-output schema, if any.
   * @returns The session id.
   */
  async function createSession(warehouseConnectionId: string, signal: AbortSignal, outputSchema?: OutputSchema): Promise<string> {
    let response: Response;
    try {
      response = await fetchFn(`${base}/agent/session`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ warehouseConnectionId, persona: "transformer", ...(outputSchema ? { outputSchema } : {}) }),
        signal: AbortSignal.any([signal, AbortSignal.timeout(options.timeoutMs)]),
      });
    } catch {
      if (signal.aborted) throw new ConversationAbortedError();
      throw unavailable("no response");
    }
    const text = await response.text();
    let body: unknown;
    try {
      body = text === "" ? null : (JSON.parse(text) as unknown);
    } catch {
      body = null;
    }
    const message = errorMessage(body);
    if (response.status === 201) {
      const id = (body as { sessionId?: unknown } | null)?.sessionId;
      if (typeof id === "string") return id;
      throw unavailable("no session id");
    }
    if (response.status === 409) {
      throw new HttpError(409, "agent_not_configured", message ?? "Save an API key and model in user settings first");
    }
    if (response.status === 404) throw new HttpError(404, "not_found", message ?? "Warehouse connection not found");
    if (response.status === 422) throw new HttpError(422, "warehouse_not_supported", message ?? "Only Postgres warehouses are supported");
    throw unavailable(message ?? `unexpected response (${String(response.status)})`);
  }

  /**
   * Deletes a session. Errors are ignored: the session may already be gone,
   * and idle sessions expire anyway.
   * @param sessionId - Session to delete.
   */
  async function deleteSession(sessionId: string): Promise<void> {
    try {
      await fetchFn(`${base}/agent/session/${encodeURIComponent(sessionId)}`, {
        method: "DELETE",
        signal: AbortSignal.timeout(options.timeoutMs),
      });
    } catch {
      // Already gone, or the agent service is down: nothing to clean up here.
    }
  }

  return {
    async ping() {
      try {
        const reply = await getJson(fetchFn, `${base}/agent/health`, options.timeoutMs, () => unavailable("no response"));
        return reply.status === 200;
      } catch {
        return false;
      }
    },

    async startConversation(warehouseConnectionId, signal, outputSchema) {
      const sessionId = await createSession(warehouseConnectionId, signal, outputSchema);
      const socket = new WebSocket(`${base.replace(/^http/, "ws")}/agent/session/${sessionId}/socket`);

      // The reply being waited for, if any.
      let pending: {
        resolve: (reply: AgentReply) => void;
        reject: (error: Error) => void;
        text: string;
        toolCalls: number;
        sentAt: number;
        firstFrameMs: number | null;
      } | null = null;
      let closed = false;
      let opened = false;
      let readyResolve: (() => void) | null = null;
      let readyReject: ((error: Error) => void) | null = null;

      socket.addEventListener("message", (event: MessageEvent) => {
        let frame: Frame;
        try {
          frame = JSON.parse(String(event.data)) as Frame;
        } catch {
          return;
        }
        if (frame.type === "ready") {
          opened = true;
          readyResolve?.();
          return;
        }
        if (!pending) return;
        const current = pending;
        current.firstFrameMs ??= performance.now() - current.sentAt;
        if (frame.type === "text-delta") current.text += frame.text ?? "";
        else if (frame.type === "tool-call") current.toolCalls += 1;
        else if (frame.type === "done") {
          pending = null;
          current.resolve({
            text: frame.finalOutput ?? current.text,
            usage: readUsage(frame.usage),
            toolCalls: current.toolCalls,
            firstFrameMs: current.firstFrameMs,
          });
        } else if (frame.type === "error") {
          pending = null;
          current.reject(frameError(frame));
        } else if (frame.type === "cancelled") {
          pending = null;
          current.reject(new ConversationAbortedError());
        }
      });
      socket.addEventListener("close", () => {
        closed = true;
        readyReject?.(unavailable("the chat socket closed"));
        if (pending) {
          const current = pending;
          pending = null;
          current.reject(unavailable("the chat socket closed"));
        }
      });

      /** Closes the socket and deletes the session. */
      const cleanUp = async (): Promise<void> => {
        if (!closed) {
          if (pending) socket.send(JSON.stringify({ type: "cancel" }));
          socket.close();
        }
        await deleteSession(sessionId);
      };

      // Wait for the server's `ready` frame (or failure, or abort).
      try {
        await new Promise<void>((resolve, reject) => {
          if (opened) {
            resolve();
            return;
          }
          readyResolve = resolve;
          readyReject = reject;
          signal.addEventListener("abort", () => {
            reject(new ConversationAbortedError());
          }, { once: true });
          socket.addEventListener("error", () => {
            reject(unavailable("the chat socket failed to open"));
          }, { once: true });
        });
      } catch (error) {
        await cleanUp();
        throw error;
      } finally {
        readyResolve = null;
        readyReject = null;
      }

      return {
        send(text, sendSignal) {
          if (sendSignal.aborted) return Promise.reject(new ConversationAbortedError());
          if (closed) return Promise.reject(unavailable("the chat socket closed"));
          return new Promise<AgentReply>((resolve, reject) => {
            // The fixer passes the same signal to every attempt, so this
            // attempt's abort handler must only act on this attempt's reply
            // (an earlier attempt's handler used to clear a later attempt's
            // reply, leaving it unsettled forever), and must be removed as
            // soon as the attempt settles, however it settles.
            const onAbort = (): void => {
              if (pending !== entry) return;
              pending = null;
              if (!closed) socket.send(JSON.stringify({ type: "cancel" }));
              entry.reject(new ConversationAbortedError());
            };
            const entry: NonNullable<typeof pending> = {
              resolve: (reply) => {
                sendSignal.removeEventListener("abort", onAbort);
                resolve(reply);
              },
              reject: (error) => {
                sendSignal.removeEventListener("abort", onAbort);
                reject(error);
              },
              text: "",
              toolCalls: 0,
              sentAt: performance.now(),
              firstFrameMs: null,
            };
            pending = entry;
            sendSignal.addEventListener("abort", onAbort, { once: true });
            socket.send(JSON.stringify({ type: "message", text }));
          });
        },
        close: cleanUp,
      };
    },
  };
}

/**
 * Runs the real agent app on a random port with fake upstreams and the
 * Agents SDK's ScriptedModel, plus helpers to call it over HTTP and WebSocket.
 */
import type { Model, ModelProvider } from "@openai/agents";
import { ScriptedModel } from "@openai/agents/testing";
import type { Server } from "bun";
import { createApp, type App } from "../../src/app.ts";
import type { ServerFrame } from "../../src/chat/protocol.ts";
import type { SocketData } from "../../src/chat/socket.ts";
import {
  createFakeClock,
  createFakeSqlRunner,
  createFakeUsersClient,
  createFakeWarehouseClient,
  type FakeClock,
  type FakeSqlRunner,
  type FakeUsersClient,
  type FakeWarehouseClient,
} from "./fakes.ts";

/** Origin the test app allows. */
export const TEST_ORIGIN = "http://localhost:3000";

/** A running test service. */
export interface Harness {
  app: App;
  server: Server<SocketData>;
  users: FakeUsersClient;
  warehouse: FakeWarehouseClient;
  sql: FakeSqlRunner;
  clock: FakeClock;
  /** The scripted model every run uses; enqueue steps on it. */
  model: ScriptedModel;
  /** API keys passed to the model provider factory, in order. */
  providerKeys: string[];
  /** Model names the runs asked for, in order. */
  modelNames: (string | undefined)[];
  /** Unexpected errors the app logged. */
  loggedErrors: unknown[];
  /** Base URL, e.g. `http://127.0.0.1:12345`. */
  baseUrl: string;
  stop: () => Promise<void>;
}

/**
 * Starts the app on a random port.
 * @param options - Optional limits.
 * @param options.maxTurns - Most model turns per message (default 5).
 * @param options.inspectorMaxTurns - Most turns for Inspector sessions (default 8).
 * @param options.transformerMaxTurns - Most turns for transformer sessions (default 10).
 */
export function startHarness(
  options: { maxTurns?: number; inspectorMaxTurns?: number; transformerMaxTurns?: number } = {},
): Harness {
  const users = createFakeUsersClient();
  const warehouse = createFakeWarehouseClient();
  const sql = createFakeSqlRunner();
  const clock = createFakeClock();
  const model = new ScriptedModel();
  const providerKeys: string[] = [];
  const modelNames: (string | undefined)[] = [];
  const loggedErrors: unknown[] = [];
  let baseUrl = "";

  const app = createApp({
    users,
    warehouse,
    sql,
    modelProviderFor: (apiKey): ModelProvider => {
      providerKeys.push(apiKey);
      return {
        getModel(name?: string): Model {
          modelNames.push(name);
          return model;
        },
      };
    },
    corsOrigin: TEST_ORIGIN,
    maxTurns: options.maxTurns ?? 5,
    inspectorMaxTurns: options.inspectorMaxTurns ?? 8,
    transformerMaxTurns: options.transformerMaxTurns ?? 10,
    sessionTtlMinutes: 60,
    toolOutputMaxChars: 20_000,
    internalToken: "harness-token",
    selfUrl: () => baseUrl,
    now: clock.now,
    onError: (error) => loggedErrors.push(error),
  });
  const server = Bun.serve<SocketData>({ hostname: "127.0.0.1", port: 0, fetch: app.fetch, websocket: app.websocket });
  baseUrl = `http://127.0.0.1:${String(server.port)}`;

  return {
    app,
    server,
    users,
    warehouse,
    sql,
    clock,
    model,
    providerKeys,
    modelNames,
    loggedErrors,
    baseUrl,
    async stop() {
      await app.close();
      await server.stop(true);
    },
  };
}

/** A parsed HTTP response. */
export interface CallResult {
  status: number;
  /** Parsed JSON body, or `null` when empty. */
  body: unknown;
  text: string;
}

/**
 * Calls the service over HTTP.
 * @param harness - Running harness.
 * @param method - HTTP method.
 * @param path - Path, e.g. `/agent/health`.
 * @param body - Value sent as JSON.
 */
export async function call(harness: Harness, method: string, path: string, body?: unknown): Promise<CallResult> {
  const init: RequestInit = { method, headers: { "Content-Type": "application/json" } };
  if (body !== undefined) init.body = JSON.stringify(body);
  const response = await fetch(`${harness.baseUrl}${path}`, init);
  const text = await response.text();
  return { status: response.status, text, body: text === "" ? null : (JSON.parse(text) as unknown) };
}

/**
 * Creates a session for a connection and returns its id.
 * @param harness - Running harness.
 * @param connectionId - Warehouse connection id.
 * @param persona - Optional persona (`gandolf` when left out).
 */
export async function createSession(harness: Harness, connectionId: string, persona?: string): Promise<string> {
  const body = persona === undefined ? { warehouseConnectionId: connectionId } : { warehouseConnectionId: connectionId, persona };
  const result = await call(harness, "POST", "/agent/session", body);
  if (result.status !== 201) throw new Error(`Session create failed: ${result.text}`);
  return (result.body as { sessionId: string }).sessionId;
}

/** A WebSocket client that collects server frames. */
export interface ChatClient {
  socket: WebSocket;
  frames: ServerFrame[];
  /** Close code and reason, once closed. */
  closed: Promise<{ code: number; reason: string }>;
  send: (frame: unknown) => void;
  /**
   * Waits until a frame matches, returning it.
   * @param predicate - Frame test.
   * @param timeoutMs - Give up after this long.
   */
  waitFor: (predicate: (frame: ServerFrame) => boolean, timeoutMs?: number) => Promise<ServerFrame>;
}

/**
 * Opens a chat socket and waits for it to connect.
 * @param harness - Running harness.
 * @param sessionId - Session to attach to.
 * @param headers - Extra request headers (e.g. Origin).
 */
export async function openChat(harness: Harness, sessionId: string, headers: Record<string, string> = {}): Promise<ChatClient> {
  const url = `${harness.baseUrl.replace("http", "ws")}/agent/session/${sessionId}/socket`;
  // Bun's WebSocket accepts headers in its options.
  const socket = new WebSocket(url, { headers } as unknown as string[]);
  const frames: ServerFrame[] = [];
  const waiters: (() => void)[] = [];
  socket.addEventListener("message", (event: MessageEvent) => {
    frames.push(JSON.parse(String(event.data)) as ServerFrame);
    for (const wake of waiters.splice(0)) wake();
  });
  const closed = new Promise<{ code: number; reason: string }>((resolve) => {
    socket.addEventListener("close", (event: CloseEvent) => {
      resolve({ code: event.code, reason: event.reason });
      for (const wake of waiters.splice(0)) wake();
    });
  });
  await new Promise<void>((resolve, reject) => {
    socket.addEventListener("open", () => {
      resolve();
    });
    socket.addEventListener("error", () => {
      reject(new Error("WebSocket failed to open"));
    });
  });

  return {
    socket,
    frames,
    closed,
    send: (frame) => {
      socket.send(typeof frame === "string" ? frame : JSON.stringify(frame));
    },
    async waitFor(predicate, timeoutMs = 3000) {
      const deadline = Date.now() + timeoutMs;
      for (;;) {
        const found = frames.find(predicate);
        if (found) return found;
        if (Date.now() > deadline || socket.readyState === WebSocket.CLOSED) {
          throw new Error(`Timed out waiting for a frame; got ${JSON.stringify(frames)}`);
        }
        await new Promise<void>((resolve) => {
          waiters.push(resolve);
          setTimeout(resolve, 50);
        });
      }
    },
  };
}

/**
 * Frame type predicate.
 * @param type - Frame type to match.
 */
export const isType =
  (type: ServerFrame["type"]) =>
  (frame: ServerFrame): boolean =>
    frame.type === type;

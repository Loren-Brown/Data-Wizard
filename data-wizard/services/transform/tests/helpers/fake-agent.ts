/**
 * A fake agent service for tests: the session REST endpoints and the chat
 * WebSocket, on a random port. Replies are scripted per message; it records
 * sessions created (with their output schema) and deleted, messages
 * received, and cancels. `done` frames carry a fixed `usage`.
 */
import type { Server, ServerWebSocket } from "bun";

/** What the fake does with the next chat message. */
export type ScriptedStep =
  | { kind: "reply"; text: string; delayMs?: number; toolCalls?: number; omitUsage?: boolean }
  | { kind: "error"; error: string; message: string }
  | { kind: "hang" }
  | { kind: "close" };

/** A running fake agent service. */
export interface FakeAgent {
  baseUrl: string;
  /** Steps for upcoming messages, consumed in order. */
  script: ScriptedStep[];
  /**
   * Picks the step for a message instead of the script (for parallel
   * batches, whose order isn't fixed). Returning `undefined` falls back to the script.
   */
  respond: ((text: string, sessionId: string) => ScriptedStep | undefined) | null;
  /** Status for the next session create (default 201). */
  createStatus: number;
  sessionsCreated: { id: string; warehouseConnectionId: string; persona: unknown; outputSchema: unknown }[];
  sessionsDeleted: string[];
  messages: string[];
  cancels: number;
  /** Peak number of sockets open at once. */
  peakSockets: number;
  healthy: boolean;
  stop(): Promise<void>;
}

/** Starts a fake agent service on a random port. */
export function startFakeAgent(): FakeAgent {
  let open = 0;
  const fake: FakeAgent = {
    baseUrl: "",
    script: [],
    respond: null,
    createStatus: 201,
    sessionsCreated: [],
    sessionsDeleted: [],
    messages: [],
    cancels: 0,
    peakSockets: 0,
    healthy: true,
    stop: () => Promise.resolve(),
  };

  /**
   * Sends one JSON frame.
   * @param ws - Socket.
   * @param frame - Frame.
   */
  const send = (ws: ServerWebSocket<{ id: string }>, frame: unknown): void => {
    ws.send(JSON.stringify(frame));
  };

  const server: Server<{ id: string }> = Bun.serve<{ id: string }>({
    hostname: "127.0.0.1",
    port: 0,
    async fetch(request, srv) {
      const url = new URL(request.url);
      if (url.pathname === "/agent/health") {
        return Response.json({ status: fake.healthy ? "ok" : "unavailable" }, { status: fake.healthy ? 200 : 503 });
      }
      if (url.pathname === "/agent/session" && request.method === "POST") {
        const body = (await request.json()) as { warehouseConnectionId: string; persona?: unknown; outputSchema?: unknown };
        if (fake.createStatus !== 201) {
          return Response.json({ error: { code: "x", message: `create failed (${String(fake.createStatus)})` } }, { status: fake.createStatus });
        }
        const id = crypto.randomUUID();
        fake.sessionsCreated.push({ id, warehouseConnectionId: body.warehouseConnectionId, persona: body.persona, outputSchema: body.outputSchema });
        return Response.json({ sessionId: id, warehouseConnectionId: body.warehouseConnectionId, persona: body.persona, model: "m", createdAt: "" }, { status: 201 });
      }
      const match = /^\/agent\/session\/([^/]+)(\/socket)?$/.exec(url.pathname);
      if (match?.[1] && request.method === "DELETE" && !match[2]) {
        fake.sessionsDeleted.push(match[1]);
        return new Response(null, { status: 204 });
      }
      if (match?.[1] && match[2] && srv.upgrade(request, { data: { id: match[1] } })) return undefined;
      return new Response("not found", { status: 404 });
    },
    websocket: {
      open(ws) {
        open += 1;
        fake.peakSockets = Math.max(fake.peakSockets, open);
        send(ws, { type: "ready", sessionId: ws.data.id, model: "m" });
      },
      close() {
        open -= 1;
      },
      message(ws, raw) {
        const frame = JSON.parse(String(raw)) as { type: string; text?: string };
        if (frame.type === "cancel") {
          fake.cancels += 1;
          send(ws, { type: "cancelled" });
          return;
        }
        fake.messages.push(frame.text ?? "");
        const step = fake.respond?.(frame.text ?? "", ws.data.id) ?? fake.script.shift() ?? { kind: "reply", text: "{}" };
        if (step.kind === "hang") return;
        if (step.kind === "close") {
          ws.close(1011, "boom");
          return;
        }
        if (step.kind === "error") {
          send(ws, { type: "error", error: step.error, message: step.message });
          return;
        }
        const toolCalls = step.toolCalls ?? 0;
        setTimeout(() => {
          for (let call = 0; call < toolCalls; call += 1) {
            send(ws, { type: "tool-call", callId: `c${String(call)}`, name: "getData", arguments: "{}" });
            send(ws, { type: "tool-result", callId: `c${String(call)}`, name: "getData", output: "[]" });
          }
          send(ws, { type: "text-delta", text: step.text });
          const usage = { requests: toolCalls > 0 ? 2 : 1, inputTokens: 100, outputTokens: 20 };
          send(ws, step.omitUsage === true ? { type: "done", finalOutput: step.text } : { type: "done", finalOutput: step.text, usage });
        }, step.delayMs ?? 0);
      },
    },
  });
  fake.baseUrl = `http://127.0.0.1:${String(server.port)}`;
  fake.stop = async () => {
    await server.stop(true);
  };
  return fake;
}

/** One table of a scripted transformer reply. */
export interface ReplyTableInput {
  schema?: string;
  name?: string;
  mode?: "replace" | "new";
  sql?: string;
  primaryKey?: string[];
}

/**
 * Builds a transformer reply. Defaults to a valid fix of employee.messy.
 * @param tables - Tables (fields default to the employee.messy replace table).
 * @param summary - Summary shown to the user.
 */
export function transformReply(tables: ReplyTableInput[] = [{}], summary = "Status values now use one spelling per state."): string {
  return JSON.stringify({
    summary,
    tables: tables.map((table) => ({
      schema: table.schema ?? "employee",
      name: table.name ?? "messy",
      mode: table.mode ?? "replace",
      sql: table.sql ?? "SELECT t.employee_id, {{ title_case('t.status') }} AS status FROM {{ source('employee', 'messy') }} AS t",
      primaryKey: table.primaryKey ?? ["employee_id"],
    })),
  });
}

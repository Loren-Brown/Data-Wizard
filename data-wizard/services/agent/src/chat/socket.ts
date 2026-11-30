/**
 * Bun WebSocket handlers for chat. One socket per session: a new socket
 * replaces the old one (closed with 4000). A run belongs to the socket that
 * started it: closing that socket, or sending `cancel`, aborts the run.
 */
import type { ServerWebSocket, WebSocketHandler } from "bun";
import { runTurn, type TurnDeps } from "../agent/run-turn.ts";
import type { ChatSocket, SessionStore } from "../session-store.ts";
import { parseClientFrame, type ServerFrame } from "./protocol.ts";

/** WebSocket close code sent to a socket replaced by a newer one. */
export const CLOSE_REPLACED = 4000;
/** WebSocket close code sent when the session does not exist. */
export const CLOSE_NO_SESSION = 4004;
/** Largest frame accepted; bigger frames close the socket (1009). */
export const MAX_FRAME_BYTES = 64 * 1024;

/** Per-socket data, set when the request is upgraded. */
export interface SocketData {
  sessionId: string;
  /** The socket's ChatSocket wrapper, created on open. */
  chat?: ChatSocket;
}

/**
 * Wraps a Bun socket as a ChatSocket that stops sending once closed.
 * @param ws - Bun WebSocket.
 */
function wrap(ws: ServerWebSocket<SocketData>): ChatSocket & { closed: boolean } {
  const chat = {
    closed: false,
    sendFrame(frame: unknown) {
      if (!chat.closed) ws.send(JSON.stringify(frame));
    },
    close(code: number, reason: string) {
      if (chat.closed) return;
      chat.closed = true;
      ws.close(code, reason);
    },
  };
  return chat;
}

/**
 * Creates the chat WebSocket handlers.
 * @param store - Session store.
 * @param turnDeps - What each run needs.
 */
export function createChatSocketHandlers(store: SessionStore, turnDeps: TurnDeps): WebSocketHandler<SocketData> {
  return {
    maxPayloadLength: MAX_FRAME_BYTES,

    open(ws) {
      const session = store.get(ws.data.sessionId);
      if (!session) {
        ws.close(CLOSE_NO_SESSION, "Session not found");
        return;
      }
      const chat = wrap(ws);
      ws.data.chat = chat;
      // A newer socket replaces the old one (for example after a page refresh).
      session.socket?.close(CLOSE_REPLACED, "Replaced by a newer connection");
      session.socket = chat;
      store.touch(session);
      const ready: ServerFrame = { type: "ready", sessionId: session.id, model: session.model };
      chat.sendFrame(ready);
    },

    message(ws, raw) {
      const chat = ws.data.chat;
      const session = store.get(ws.data.sessionId);
      if (!chat || !session) {
        ws.close(CLOSE_NO_SESSION, "Session not found");
        return;
      }
      const send = (frame: ServerFrame): void => {
        chat.sendFrame(frame);
      };
      const parsed = parseClientFrame(raw);
      if (!parsed.ok) {
        send({ type: "error", error: "invalid_message", message: parsed.message });
        return;
      }
      if (parsed.frame.type === "cancel") {
        // Only this socket's own run can be cancelled; with no run it's a no-op.
        if (session.run?.socket === chat) session.run.controller.abort();
        return;
      }
      if (session.run) {
        send({ type: "error", error: "run_in_progress", message: "Wait for the current answer, or cancel it" });
        return;
      }

      const controller = new AbortController();
      session.run = { controller, socket: chat };
      store.touch(session);
      void runTurn(session, parsed.frame.text, turnDeps, controller.signal, send).finally(() => {
        if (session.run?.controller === controller) session.run = null;
        store.touch(session);
      });
    },

    close(ws) {
      const chat = ws.data.chat as (ChatSocket & { closed: boolean }) | undefined;
      if (!chat) return;
      chat.closed = true;
      const session = store.get(ws.data.sessionId);
      if (!session) return;
      if (session.socket === chat) session.socket = null;
      if (session.run?.socket === chat) session.run.controller.abort();
    },
  };
}

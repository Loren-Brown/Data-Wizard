/**
 * The chat WebSocket protocol: JSON text frames between the client and the
 * agent service. See the "WebSocket chat protocol" section of the README.
 */

/** Longest chat message a client may send (data quality prompts carry a data sample). */
export const MAX_MESSAGE_CHARS = 32_000;

/** Most characters of tool output put in a `tool-result` frame (the model gets all of it). */
export const TOOL_RESULT_FRAME_MAX_CHARS = 2000;

/** Error codes sent in `error` frames. */
export type ChatErrorCode =
  | "invalid_message"
  | "run_in_progress"
  | "agent_not_configured"
  | "invalid_api_key"
  | "max_turns_exceeded"
  | "agent_error";

/** Model usage for one run (all its model requests), sent on `done`. */
export interface RunUsage {
  /** Model requests (turns) made. */
  requests: number;
  inputTokens: number;
  outputTokens: number;
}

/** Frames the client sends. */
export type ClientFrame = { type: "message"; text: string } | { type: "cancel" };

/** Frames the server sends. */
export type ServerFrame =
  | { type: "ready"; sessionId: string; model: string }
  | { type: "text-delta"; text: string }
  | { type: "tool-call"; callId: string; name: string; arguments: string }
  | { type: "tool-result"; callId: string; name: string; output: string }
  | { type: "done"; finalOutput: string; usage?: RunUsage }
  | { type: "cancelled" }
  | { type: "error"; error: ChatErrorCode; message: string };

/** Result of parsing a client frame: the frame, or why it was rejected. */
export type ParsedClientFrame = { ok: true; frame: ClientFrame } | { ok: false; message: string };

/**
 * Parses and validates one client frame.
 * @param raw - Text (or binary) WebSocket message.
 */
export function parseClientFrame(raw: string | Buffer): ParsedClientFrame {
  if (typeof raw !== "string") return { ok: false, message: "Frames must be JSON text" };
  let value: unknown;
  try {
    value = JSON.parse(raw) as unknown;
  } catch {
    return { ok: false, message: "Frames must be JSON" };
  }
  if (typeof value !== "object" || value === null || Array.isArray(value)) {
    return { ok: false, message: "Frames must be JSON objects" };
  }
  const record = value as Record<string, unknown>;
  if (record.type === "cancel") return { ok: true, frame: { type: "cancel" } };
  if (record.type !== "message") return { ok: false, message: 'type must be "message" or "cancel"' };
  const text = record.text;
  if (typeof text !== "string" || text.trim() === "" || text.length > MAX_MESSAGE_CHARS) {
    return { ok: false, message: `text must be 1-${String(MAX_MESSAGE_CHARS)} characters` };
  }
  return { ok: true, frame: { type: "message", text } };
}

/**
 * Runs one chat turn: reads the user's key and model, runs Gandolf with
 * streaming, and sends frames as the run progresses. Never throws: every
 * failure ends in exactly one `error` (or `cancelled`) frame.
 */
import { MaxTurnsExceededError, Runner } from "@openai/agents";
import { toFrames } from "../chat/events.ts";
import type { ChatErrorCode, ServerFrame } from "../chat/protocol.ts";
import { HttpError } from "../http.ts";
import type { AgentSession } from "../session-store.ts";
import type { UsersClient } from "../users-client.ts";
import { createGandolf } from "./gandolf.ts";
import { createInspector } from "./inspector.ts";
import { createTransformer } from "./transformer.ts";
import type { ModelProviderFactory } from "./model-provider.ts";

/** What a turn needs besides the session. */
export interface TurnDeps {
  users: UsersClient;
  modelProviderFor: ModelProviderFactory;
  /** Most model turns per message for Gandolf. */
  maxTurns: number;
  /** Most model turns per message for the Inspector (checks need more tool calls). */
  inspectorMaxTurns: number;
  /** Most model turns per message for the transformer (writing and testing SQL). */
  transformerMaxTurns: number;
  /** Logs unexpected errors (never with the key). */
  logError: (error: unknown) => void;
}

/**
 * Builds an error frame.
 * @param error - Error code.
 * @param message - Message for the user.
 */
const errorFrame = (error: ChatErrorCode, message: string): ServerFrame => ({ type: "error", error, message });

/**
 * Maps a run failure to an error frame. Provider messages are not forwarded:
 * some echo part of the key.
 * @param error - Anything the run threw.
 */
export function toErrorFrame(error: unknown): ServerFrame {
  if (error instanceof MaxTurnsExceededError) {
    return errorFrame("max_turns_exceeded", "Gandolf took too many steps without finishing. Try a narrower question.");
  }
  if (error instanceof HttpError) {
    return errorFrame(error.code === "agent_not_configured" ? "agent_not_configured" : "agent_error", error.message);
  }
  const status = (error as { status?: unknown } | null)?.status;
  if (status === 401 || status === 403) {
    return errorFrame("invalid_api_key", "The model provider rejected your API key. Check it in user settings.");
  }
  if (typeof status === "number") {
    return errorFrame("agent_error", `The model provider returned an error (HTTP ${String(status)}). Try again.`);
  }
  return errorFrame("agent_error", "Gandolf ran into an unexpected problem. Try again.");
}

/**
 * Reads a signal's state at call time (the run can abort it while awaiting).
 * @param signal - Abort signal.
 */
function isAborted(signal: AbortSignal): boolean {
  return signal.aborted;
}

/**
 * Runs one turn of the conversation.
 * @param session - The chat session (its history is updated by the SDK).
 * @param text - The user's message.
 * @param deps - Users client, model providers, limits, logger.
 * @param signal - Aborts the run (cancel, socket closed, session deleted).
 * @param send - Sends one frame to the client.
 */
export async function runTurn(
  session: AgentSession,
  text: string,
  deps: TurnDeps,
  signal: AbortSignal,
  send: (frame: ServerFrame) => void,
): Promise<void> {
  try {
    const secret = await deps.users.getAgentSecret(session.userId);
    if (secret === null) {
      send(errorFrame("agent_not_configured", "Save an API key and model in user settings first."));
      return;
    }
    if (signal.aborted) {
      send({ type: "cancelled" });
      return;
    }

    // Tracing is off: traces would go to OpenAI, with user data, and fail with an OpenRouter key.
    const runner = new Runner({ modelProvider: deps.modelProviderFor(secret.apiKey), tracingDisabled: true });
    // Each persona has its own agent and turn limit.
    let agent;
    let maxTurns: number;
    if (session.persona === "inspector") {
      agent = createInspector(session.mcp, secret.model, session.outputSchema);
      maxTurns = deps.inspectorMaxTurns;
    } else if (session.persona === "transformer") {
      agent = createTransformer(session.mcp, secret.model, session.outputSchema);
      maxTurns = deps.transformerMaxTurns;
    } else {
      agent = createGandolf(session.mcp, secret.model);
      maxTurns = deps.maxTurns;
    }
    const result = await runner.run(agent, text, {
      stream: true,
      session: session.history,
      maxTurns,
      signal,
    });
    for await (const event of result) {
      for (const frame of toFrames(event)) send(frame);
    }
    await result.completed;

    if (isAborted(signal) || result.cancelled) {
      send({ type: "cancelled" });
      return;
    }
    // A failed stream records its error instead of throwing.
    const failure: unknown = result.error;
    if (failure !== undefined && failure !== null) {
      throw failure instanceof Error ? failure : new Error("The run failed");
    }
    const output: unknown = result.finalOutput;
    // Structured output arrives as an object; it is sent as JSON text.
    const { requests, inputTokens, outputTokens } = result.state.usage;
    send({
      type: "done",
      finalOutput: typeof output === "string" ? output : JSON.stringify(output ?? ""),
      usage: { requests, inputTokens, outputTokens },
    });
  } catch (error) {
    if (isAborted(signal)) {
      send({ type: "cancelled" });
      return;
    }
    const frame = toErrorFrame(error);
    // Log only unexpected failures. Provider errors (they carry an HTTP
    // status) are not logged: their messages can echo part of the key.
    const status = (error as { status?: unknown } | null)?.status;
    const unexpected = !(error instanceof HttpError) && !(error instanceof MaxTurnsExceededError);
    if (unexpected && typeof status !== "number") deps.logError(error);
    send(frame);
  }
}

/**
 * Maps the Agents SDK's stream events to chat frames: text deltas from the
 * model, and tool calls and results from run items. Other events are dropped.
 */
import type { RunStreamEvent } from "@openai/agents";
import { truncate } from "../mcp/tools.ts";
import { contentText } from "./content.ts";
import { TOOL_RESULT_FRAME_MAX_CHARS, type ServerFrame } from "./protocol.ts";

/**
 * Converts one SDK stream event to zero or one frames.
 * @param event - Event from the streamed run.
 */
export function toFrames(event: RunStreamEvent): ServerFrame[] {
  if (event.type === "raw_model_stream_event") {
    return event.data.type === "output_text_delta" ? [{ type: "text-delta", text: event.data.delta }] : [];
  }
  if (event.type !== "run_item_stream_event") return [];

  const raw = event.item.rawItem as unknown as Record<string, unknown>;
  const callId = typeof raw.callId === "string" ? raw.callId : "";
  const name = typeof raw.name === "string" ? raw.name : "";
  if (event.name === "tool_called" && raw.type === "function_call") {
    return [{ type: "tool-call", callId, name, arguments: typeof raw.arguments === "string" ? raw.arguments : "" }];
  }
  if (event.name === "tool_output" && raw.type === "function_call_result") {
    return [{ type: "tool-result", callId, name, output: truncate(contentText(raw.output), TOOL_RESULT_FRAME_MAX_CHARS) }];
  }
  return [];
}

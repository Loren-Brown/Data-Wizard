/**
 * Turns the SDK's stored conversation items into the simple `ChatMessage`
 * list returned by `GET /agent/session/{sessionId}/messages`, so a client
 * can redraw the chat without knowing the SDK's item format.
 */
import type { AgentInputItem } from "@openai/agents";
import { contentText } from "./chat/content.ts";
import type { ChatMessage } from "./types.ts";

/**
 * Returns a value when it is a string, otherwise an empty string.
 * @param value - Any value.
 */
const text = (value: unknown): string => (typeof value === "string" ? value : "");

/**
 * Converts stored items to chat messages, in order. A tool call and its
 * result become one `tool` entry at the call's position.
 * @param items - Items from the session's history.
 */
export function toChatMessages(items: readonly AgentInputItem[]): ChatMessage[] {
  const messages: ChatMessage[] = [];
  const toolsByCallId = new Map<string, Extract<ChatMessage, { role: "tool" }>>();

  for (const item of items) {
    const record = item as unknown as Record<string, unknown>;
    if (record.type === "function_call") {
      const tool: Extract<ChatMessage, { role: "tool" }> = {
        role: "tool",
        callId: text(record.callId),
        name: text(record.name),
        arguments: text(record.arguments),
        output: "",
      };
      toolsByCallId.set(tool.callId, tool);
      messages.push(tool);
    } else if (record.type === "function_call_result") {
      const tool = toolsByCallId.get(text(record.callId));
      if (tool) tool.output = contentText(record.output);
    } else if (record.role === "user" || record.role === "assistant") {
      const content = contentText(record.content);
      if (content !== "") messages.push({ role: record.role, text: content });
    }
  }
  return messages;
}

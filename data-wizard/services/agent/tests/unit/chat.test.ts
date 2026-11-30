/** Tests for the chat frame protocol, event mapping, and history mapping (agent plan cases 32–33). */
import { describe, expect, test } from "bun:test";
import { RunItemStreamEvent, RunRawModelStreamEvent, RunToolCallItem, RunToolCallOutputItem, Agent, type AgentInputItem } from "@openai/agents";
import { toFrames } from "../../src/chat/events.ts";
import { MAX_MESSAGE_CHARS, parseClientFrame } from "../../src/chat/protocol.ts";

test("the message limit fits a data quality prompt with a sample (speed-up plan)", () => {
  expect(MAX_MESSAGE_CHARS).toBeGreaterThanOrEqual(32_000);
  expect(parseClientFrame(JSON.stringify({ type: "message", text: "x".repeat(32_000) })).ok).toBe(true);
});
import { toChatMessages } from "../../src/history.ts";

describe("parseClientFrame", () => {
  test("accepts message and cancel frames", () => {
    expect(parseClientFrame('{"type":"message","text":"hi"}')).toEqual({ ok: true, frame: { type: "message", text: "hi" } });
    expect(parseClientFrame('{"type":"cancel"}')).toEqual({ ok: true, frame: { type: "cancel" } });
  });

  test.each([
    ["bad JSON", "{nope"],
    ["an array", "[]"],
    ["an unknown type", '{"type":"shout"}'],
    ["empty text", '{"type":"message","text":"  "}'],
    ["text that is not a string", '{"type":"message","text":5}'],
    ["text over the limit", JSON.stringify({ type: "message", text: "x".repeat(MAX_MESSAGE_CHARS + 1) })],
  ])("32. rejects %s", (_label, raw) => {
    expect(parseClientFrame(raw).ok).toBe(false);
  });

  test("32. rejects binary frames", () => {
    expect(parseClientFrame(Buffer.from("{}")).ok).toBe(false);
  });
});

describe("toFrames", () => {
  const agent = new Agent({ name: "test" });

  test("text deltas become text-delta frames; other model events are dropped", () => {
    expect(toFrames(new RunRawModelStreamEvent({ type: "output_text_delta", delta: "Hel" }))).toEqual([
      { type: "text-delta", text: "Hel" },
    ]);
    expect(toFrames(new RunRawModelStreamEvent({ type: "response_started" }))).toEqual([]);
  });

  test("tool calls and outputs become tool-call and tool-result frames; long output is cut", () => {
    const call = new RunToolCallItem(
      { type: "function_call", callId: "c1", name: "getData", arguments: '{"sql":"SELECT 1"}', status: "completed" },
      agent,
    );
    expect(toFrames(new RunItemStreamEvent("tool_called", call))).toEqual([
      { type: "tool-call", callId: "c1", name: "getData", arguments: '{"sql":"SELECT 1"}' },
    ]);
    const output = new RunToolCallOutputItem(
      {
        type: "function_call_result",
        callId: "c1",
        name: "getData",
        status: "completed",
        output: [{ type: "input_text", text: "x".repeat(5000) }],
      },
      agent,
      "ignored",
    );
    const [frame] = toFrames(new RunItemStreamEvent("tool_output", output));
    expect(frame?.type).toBe("tool-result");
    expect((frame as { output: string }).output.length).toBeLessThanOrEqual(2000);
  });
});

describe("toChatMessages", () => {
  test("33. user, tool, and assistant entries come back in order, with tool output joined to its call", () => {
    const items = [
      { role: "user", content: "Is movie.ratings ready?" },
      { type: "function_call", callId: "c1", name: "getTableSchema", arguments: '{"schema":"movie","table":"ratings"}', status: "completed" },
      { type: "function_call_result", callId: "c1", name: "getTableSchema", status: "completed", output: [{ type: "input_text", text: "columns…" }] },
      { type: "message", role: "assistant", status: "completed", content: [{ type: "output_text", text: "Mostly, apprentice." }] },
    ] as AgentInputItem[];
    expect(toChatMessages(items)).toEqual([
      { role: "user", text: "Is movie.ratings ready?" },
      { role: "tool", callId: "c1", name: "getTableSchema", arguments: '{"schema":"movie","table":"ratings"}', output: "columns…" },
      { role: "assistant", text: "Mostly, apprentice." },
    ]);
  });
});

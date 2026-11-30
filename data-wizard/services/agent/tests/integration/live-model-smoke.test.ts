/**
 * Live smoke test against the real model API (OpenRouter by default). Skipped
 * unless TEST_MODEL_API_KEY is set; it costs a few tokens. No tools are used.
 */
import { expect, test } from "bun:test";
import { Agent, Runner } from "@openai/agents";
import { createChatCompletionsProviderFactory } from "../../src/agent/model-provider.ts";

const apiKey = process.env.TEST_MODEL_API_KEY ?? "";
const model = process.env.TEST_MODEL ?? "openai/gpt-5-mini";
const baseUrl = process.env.MODEL_API_BASE_URL ?? "https://openrouter.ai/api/v1";

test.skipIf(apiKey === "")("a real model answers through the configured API", async () => {
  const runner = new Runner({ modelProvider: createChatCompletionsProviderFactory(baseUrl)(apiKey), tracingDisabled: true });
  const agent = new Agent({ name: "smoke", instructions: "Reply with the single word: ready", model });
  const result = await runner.run(agent, "Are you there?", { maxTurns: 1 });
  expect(typeof result.finalOutput).toBe("string");
  expect(String(result.finalOutput).length).toBeGreaterThan(0);
}, 60_000);

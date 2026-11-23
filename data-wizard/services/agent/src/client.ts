import OpenAI from "openai";
import type { AgentConfig } from "./config";

export function createLlmClient(config: AgentConfig): OpenAI {
  if (!config.OPENROUTER_API_KEY) {
    throw new Error("OPENROUTER_API_KEY is not set in data-wizard/services/agent/.env");
  }
  return new OpenAI({ apiKey: config.OPENROUTER_API_KEY, baseURL: config.OPENROUTER_BASE_URL });
}

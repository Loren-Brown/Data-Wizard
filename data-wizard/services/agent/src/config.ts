import { parseConfig } from "@data-wizard/service-common";
import { z } from "zod";

const schema = z.object({
  OPENROUTER_API_KEY: z.string().default(""),
  OPENROUTER_BASE_URL: z.string().url().default("https://openrouter.ai/api/v1"),
  OPENROUTER_MODEL: z.string().default("openai/gpt-4o-mini"),
});

export const loadConfig = (env: Record<string, string | undefined> = process.env) =>
  parseConfig(schema, 4001, env);

export type AgentConfig = ReturnType<typeof loadConfig>;

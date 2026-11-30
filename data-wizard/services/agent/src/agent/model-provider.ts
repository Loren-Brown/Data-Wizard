/**
 * Model providers for agent runs. Each run gets its own provider built with
 * the user's key, so concurrent users never share or overwrite keys (the
 * SDK's global `setDefaultOpenAIKey` is never used).
 *
 * The default target is OpenRouter: the Agents SDK's OpenAI provider pointed
 * at OpenRouter's OpenAI-compatible Chat Completions API. The Responses API
 * is turned off because OpenRouter (and other compatible APIs) serve Chat
 * Completions.
 */
import { OpenAIProvider, type ModelProvider } from "@openai/agents";

/** Builds a model provider for one user's key. */
export type ModelProviderFactory = (apiKey: string) => ModelProvider;

/**
 * Creates a factory for an OpenAI-compatible Chat Completions API.
 * @param baseUrl - API base URL, e.g. `https://openrouter.ai/api/v1`.
 */
export function createChatCompletionsProviderFactory(baseUrl: string): ModelProviderFactory {
  return (apiKey) => new OpenAIProvider({ apiKey, baseURL: baseUrl, useResponses: false });
}

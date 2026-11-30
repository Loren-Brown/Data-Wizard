/** Builds the Gandolf agent for one run. */
import { Agent, type MCPServer } from "@openai/agents";
import { AGENT_NAME, GANDOLF_INSTRUCTIONS } from "./instructions.ts";

/**
 * Creates Gandolf with the session's MCP tool server and the user's model.
 * @param mcp - Connected MCP client for the session's tools.
 * @param model - Model ID, e.g. `openai/gpt-5`; resolved by the run's model provider.
 */
export function createGandolf(mcp: MCPServer, model: string): Agent {
  return new Agent({ name: AGENT_NAME, instructions: GANDOLF_INSTRUCTIONS, model, mcpServers: [mcp] });
}

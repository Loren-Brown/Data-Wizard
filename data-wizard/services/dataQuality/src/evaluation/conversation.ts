/**
 * One batch's conversation with the Inspector: sends the evaluation prompt,
 * and re-prompts with the parser's errors until the reply is valid or the
 * fix attempts run out.
 */
import type { AgentConversation } from "../clients/agent-client.ts";
import { HttpError } from "../http.ts";
import { buildFixPrompt } from "../prompts/build-prompt.ts";
import { parseReply } from "./parse-reply.ts";
import type { Finding } from "./scoring.ts";
import { addReply, type BatchStats } from "./timing.ts";

/**
 * Talks to the agent until it returns a valid reply for the batch.
 * @param conversation - Open Inspector conversation.
 * @param prompt - The evaluation prompt.
 * @param names - The batch's column names.
 * @param fixAttempts - How many fix-up re-prompts are allowed.
 * @param signal - Aborts the conversation (timeout, shutdown, or another batch failing).
 * @param stats - Updated with each reply.
 */
export async function askAgent(
  conversation: AgentConversation,
  prompt: string,
  names: readonly string[],
  fixAttempts: number,
  signal: AbortSignal,
  stats: BatchStats,
): Promise<Map<string, Finding[]>> {
  let reply = await conversation.send(prompt, signal);
  addReply(stats, reply);
  for (let attempt = 0; ; attempt += 1) {
    const parsed = parseReply(reply.text, names);
    if (parsed.ok) return parsed.columns;
    if (attempt >= fixAttempts) {
      throw new HttpError(
        502,
        "agent_output_invalid",
        `The agent's reply could not be used after ${String(fixAttempts)} fix attempts: ${parsed.errors.slice(0, 3).join(" ")}`,
      );
    }
    stats.fixes += 1;
    reply = await conversation.send(buildFixPrompt(parsed.errors), signal);
    addReply(stats, reply);
  }
}

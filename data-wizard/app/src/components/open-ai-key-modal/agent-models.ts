/**
 * Models offered in the Open Router Key form's model picker. The agent service
 * reaches models through OpenRouter, so IDs are OpenRouter model IDs
 * (`provider/model`). The users service accepts any well-formed ID, so this
 * list can change without a database or service change.
 */

/** One model choice. */
export interface AgentModelOption {
  /** OpenRouter model ID sent to the agent, e.g. `openai/gpt-5`. */
  id: string;
  /** Name shown in the picker. */
  label: string;
  /** One-line description shown under the name. */
  note: string;
}

/** Models offered in the picker, most capable first. */
export const AGENT_MODELS: readonly AgentModelOption[] = [
  { id: "anthropic/claude-opus-5.5", label: "Claude Opus 5.5", note: "Anthropic's most capable; costs the most" },
  { id: "openai/gpt-5", label: "GPT-5", note: "OpenAI's most capable; slower and costs more" },
  { id: "openai/gpt-5-mini", label: "GPT-5 mini", note: "Faster and cheaper; good for most checks" },
  { id: "openai/gpt-5-nano", label: "GPT-5 nano", note: "Fastest and cheapest; simple questions" },
];

/** Model preselected when the user has not saved one. */
export const DEFAULT_AGENT_MODEL = "openai/gpt-5";

/**
 * Per-batch statistics and the timing line each check logs: model requests,
 * tool calls, fix attempts, tokens, time to the first frame, and total time.
 */
import type { AgentReply } from "../clients/agent-client.ts";
import type { EvaluationTarget } from "../types.ts";

/** How one batch went, for the timing line. */
export interface BatchStats {
  columns: string[];
  /** Model requests, or `null` when any reply didn't report usage. */
  requests: number | null;
  inputTokens: number | null;
  outputTokens: number | null;
  toolCalls: number;
  fixes: number;
  /** Milliseconds to the first frame of the first reply. */
  firstFrameMs: number | null;
  /** Milliseconds from starting the session to the parsed reply (or failure). */
  ms: number;
}

/**
 * Creates empty stats for a batch.
 * @param columns - The batch's column names.
 */
export function newBatchStats(columns: string[]): BatchStats {
  return { columns, requests: 0, inputTokens: 0, outputTokens: 0, toolCalls: 0, fixes: 0, firstFrameMs: null, ms: 0 };
}

/**
 * Adds a reply's usage and tool calls to a batch's stats.
 * @param stats - Stats to update.
 * @param reply - The reply.
 */
export function addReply(stats: BatchStats, reply: AgentReply): void {
  stats.toolCalls += reply.toolCalls;
  stats.firstFrameMs ??= reply.firstFrameMs;
  /**
   * Adds a number unless either side is unknown.
   * @param total - Running total.
   * @param value - Value to add.
   */
  const plus = (total: number | null, value: number | undefined): number | null =>
    total === null || value === undefined ? null : total + value;
  stats.requests = plus(stats.requests, reply.usage?.requests);
  stats.inputTokens = plus(stats.inputTokens, reply.usage?.inputTokens);
  stats.outputTokens = plus(stats.outputTokens, reply.usage?.outputTokens);
}
/**
 * Formats a count with a noun, e.g. `1 fix`, `3 requests`, `? requests`.
 * @param count - Count, or `null` when unknown.
 * @param noun - Singular noun.
 * @param plural - Plural noun (default noun + "s").
 */
function counted(count: number | null, noun: string, plural = `${noun}s`): string {
  return `${count === null ? "?" : String(count)} ${count === 1 ? noun : plural}`;
}

/**
 * Formats milliseconds as seconds with one decimal, or `?`.
 * @param ms - Milliseconds, or `null`.
 */
function seconds(ms: number | null): string {
  return ms === null ? "?" : `${(ms / 1000).toFixed(1)} s`;
}

/**
 * Builds the timing line for a check.
 * @param target - What was checked.
 * @param columnCount - Columns checked.
 * @param outcome - `ok` or `failed (<code>)`.
 * @param ms - Total milliseconds.
 * @param batches - Per-batch stats (batches never started are left out).
 */
export function timingLine(target: EvaluationTarget, columnCount: number, outcome: string, ms: number, batches: readonly BatchStats[]): string {
  const parts = batches.map((batch, index) => {
    const tokens = `${batch.inputTokens === null ? "?" : String(batch.inputTokens)} in / ${batch.outputTokens === null ? "?" : String(batch.outputTokens)} out tokens`;
    return (
      `batch ${String(index + 1)} [${batch.columns.join(", ")}]: ${counted(batch.requests, "request")}, ` +
      `${counted(batch.toolCalls, "tool call")}, ${counted(batch.fixes, "fix", "fixes")}, ${tokens}, ` +
      `first frame ${seconds(batch.firstFrameMs)}, ${seconds(batch.ms)}`
    );
  });
  return (
    `[data-quality] ${target.schema}.${target.table} (${counted(columnCount, "column")}): ${outcome} in ${seconds(ms)}, ` +
    `${counted(batches.length, "batch", "batches")}; ${parts.join("; ")}`
  );
}

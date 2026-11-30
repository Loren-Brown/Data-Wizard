/**
 * Runs one quality check (a table or a column):
 * 1. checks the connection (users service) and the table/column (warehouse
 *    service), and reads a data sample once;
 * 2. splits the columns into batches (`batchColumns`) and runs the batches in
 *    parallel (at most `concurrency` at once). Each batch is one Inspector
 *    conversation with a structured-output schema: the prompt carries the
 *    schema, the sample, and the two profiling queries; a malformed reply is
 *    re-prompted up to `fixAttempts` times;
 * 3. merges the batches, maps findings to catalog issues, and saves them all
 *    in one transaction;
 * all within `timeoutMs`. If any batch fails or time runs out, the other
 * batches are cancelled, every agent session is closed, and nothing is saved.
 * Each check that reaches the agent logs one timing line (`timing.ts`); the
 * conversation and fix loop are in `conversation.ts`.
 */
import { ConversationAbortedError, type AgentClient, type AgentConversation } from "../clients/agent-client.ts";
import { runWithConcurrency, splitIntoBatches } from "./batches.ts";
import type { EvaluationLimits } from "../config.ts";
import { HttpError, notFound } from "../http.ts";
import { buildOutputSchema } from "../prompts/output-schema.ts";
import { askAgent } from "./conversation.ts";
import { buildAggregateQuery, buildTopValuesQuery } from "../prompts/build-queries.ts";
import { buildEvaluationPrompt, type PromptInput } from "../prompts/build-prompt.ts";
import { TOP_VALUES } from "../prompts/settings.ts";
import type { QualityRepository } from "../storage/quality-repository.ts";
import { statusOf, toIssues, type Finding } from "./scoring.ts";
import { newBatchStats, timingLine, type BatchStats } from "./timing.ts";
import type { ColumnResult, EvaluationResult, EvaluationTarget, SampleRow, WarehouseColumn } from "../types.ts";
import type { UsersClient } from "../clients/users-client.ts";
import type { WarehouseClient } from "../clients/warehouse-client.ts";

/** What the evaluator needs. */
export interface EvaluatorDeps {
  users: UsersClient;
  warehouse: WarehouseClient;
  agent: AgentClient;
  repository: QualityRepository;
  limits: EvaluationLimits;
  /** Current time; tests may inject a fixed clock. */
  now?: () => Date;
  /** Logs warnings (unknown issue ids from the agent). */
  logWarning?: (message: string) => void;
  /** Logs the timing line of each check. */
  logInfo?: (message: string) => void;
}

/** Runs quality checks. */
export interface Evaluator {
  /**
   * Checks a table (every column) or one column, and saves the results.
   * @throws {HttpError} See the API's error list.
   */
  evaluate(target: EvaluationTarget): Promise<EvaluationResult>;
  /** Aborts every running check (shutdown). */
  abortAll(): void;
}

/** What every batch of one check shares. */
interface CheckContext {
  connectionId: string;
  target: EvaluationTarget;
  tableColumns: readonly WarehouseColumn[];
  sample: readonly SampleRow[];
}

/**
 * True for Postgres URIs.
 * @param address - Connection address.
 */
function isPostgres(address: string): boolean {
  return /^postgres(ql)?:\/\//i.test(address.trim());
}

/**
 * Runs one batch: opens an Inspector session with the batch's output schema,
 * asks, and always closes the session.
 * @param deps - Agent client and limits.
 * @param context - What every batch shares.
 * @param columns - The batch's columns.
 * @param signal - Aborts the batch.
 * @param stats - Filled in as the batch runs.
 */
async function runBatch(
  deps: EvaluatorDeps,
  context: CheckContext,
  columns: readonly WarehouseColumn[],
  signal: AbortSignal,
  stats: BatchStats,
): Promise<Map<string, Finding[]>> {
  const started = performance.now();
  const names = columns.map((column) => column.name);
  const { schema, table } = context.target;
  const input: PromptInput = {
    schema,
    table,
    tableColumns: context.tableColumns,
    columns,
    sample: context.sample,
    valueChars: deps.limits.sampleValueChars,
    queries: {
      aggregate: buildAggregateQuery(schema, table, names),
      topValues: buildTopValuesQuery(schema, table, names, { topValues: TOP_VALUES, valueChars: deps.limits.sampleValueChars }),
    },
  };
  let conversation: AgentConversation | null = null;
  try {
    conversation = await deps.agent.startConversation(context.connectionId, signal, buildOutputSchema(names));
    return await askAgent(conversation, buildEvaluationPrompt(input), names, deps.limits.fixAttempts, signal, stats);
  } finally {
    stats.ms = performance.now() - started;
    await conversation?.close();
  }
}

/**
 * Creates the evaluator.
 * @param deps - Clients, repository, limits, clock, logger.
 */
export function createEvaluator(deps: EvaluatorDeps): Evaluator {
  const now = deps.now ?? (() => new Date());
  const logWarning = deps.logWarning ?? ((message: string) => {
    console.warn(message);
  });
  const logInfo = deps.logInfo ?? ((message: string) => {
    console.log(message);
  });
  // Checks running now, by target key; used to refuse duplicates and to abort on shutdown.
  const running = new Map<string, AbortController>();

  return {
    async evaluate(target) {
      const key = JSON.stringify([target.warehouseConnectionId, target.schema, target.table, target.column ?? null]);
      if (running.has(key)) {
        throw new HttpError(409, "evaluation_in_progress", "This table or column is already being checked");
      }
      const controller = new AbortController();
      running.set(key, controller);
      const timer = setTimeout(() => {
        controller.abort();
      }, deps.limits.timeoutMs);
      const started = performance.now();
      // Stats of the batches that started; logged once the check ends.
      const batchStats: BatchStats[] = [];
      let columnCount = 0;

      try {
        // 1. Connection and target checks, and the sample.
        const connection = await deps.users.getConnection(target.warehouseConnectionId);
        if (!connection) throw notFound("Warehouse connection");
        if (!isPostgres(connection.address)) {
          throw new HttpError(422, "warehouse_not_supported", "Only Postgres warehouses are supported");
        }
        const description = await deps.warehouse.describe(connection.id);
        const table = description?.schemas
          .find((schema) => schema.name === target.schema)
          ?.tables.find((candidate) => candidate.name === target.table);
        if (!table) throw notFound(`Table ${target.schema}.${target.table}`);
        let columns = table.columns;
        if (target.column !== undefined) {
          columns = columns.filter((column) => column.name === target.column);
          if (columns.length === 0) throw notFound(`Column ${target.column}`);
        }
        if (columns.length === 0) throw new HttpError(422, "validation_failed", "The table has no columns");
        if (columns.length > deps.limits.maxColumns) {
          throw new HttpError(
            422,
            "too_many_columns",
            `The table has ${String(columns.length)} columns; a table check covers at most ${String(deps.limits.maxColumns)}. Check columns one at a time.`,
          );
        }
        const sample = await deps.warehouse.sample(connection.id, target.schema, target.table, deps.limits.sampleRows);
        if (sample === null) throw notFound(`Table ${target.schema}.${target.table}`);
        columnCount = columns.length;

        // 2. Ask the agent, one session per batch, in parallel.
        const context: CheckContext = { connectionId: connection.id, target, tableColumns: table.columns, sample };
        const batches = splitIntoBatches(columns, deps.limits.batchColumns);
        const batchFindings = await runWithConcurrency(batches, deps.limits.concurrency, controller.signal, (batch, signal) => {
          const stats = newBatchStats(batch.map((column) => column.name));
          batchStats.push(stats);
          return runBatch(deps, context, batch, signal, stats);
        });
        const findings = new Map<string, Finding[]>(batchFindings.flatMap((map) => [...map.entries()]));

        // 3. Score and save (one transaction for every batch).
        const evaluatedAt = now();
        const scored = columns.map((column) => {
          const result = toIssues(findings.get(column.name) ?? []);
          if (result.unknownIds.length > 0) {
            logWarning(`Agent reported unknown issue ids for ${column.name}: ${result.unknownIds.join(", ")}`);
          }
          return { column: column.name, issues: result.issues };
        });
        const saved = await deps.repository.saveEvaluation({
          connectionId: connection.id,
          userId: connection.userId,
          schema: target.schema,
          table: target.table,
          evaluatedAt,
          columns: scored,
        });
        const results: ColumnResult[] = scored.map(({ column }) => {
          const issues = saved.get(column) ?? [];
          return { column, status: statusOf(issues), issues };
        });
        if (batchStats.length > 0) logInfo(timingLine(target, columnCount, "ok", performance.now() - started, batchStats));
        return {
          warehouseConnectionId: connection.id,
          schema: target.schema,
          table: target.table,
          evaluatedAt: evaluatedAt.toISOString(),
          columns: results,
        };
      } catch (caught) {
        let error = caught;
        if (caught instanceof ConversationAbortedError || controller.signal.aborted) {
          error = new HttpError(
            504,
            "evaluation_timeout",
            `The check did not finish within ${String(Math.round(deps.limits.timeoutMs / 1000))} seconds`,
          );
        }
        if (batchStats.length > 0) {
          const code = error instanceof HttpError ? error.code : "internal_error";
          logInfo(timingLine(target, columnCount, `failed (${code})`, performance.now() - started, batchStats));
        }
        throw error;
      } finally {
        clearTimeout(timer);
        running.delete(key);
      }
    },

    abortAll() {
      for (const controller of running.values()) controller.abort();
    },
  };
}

/**
 * Runs one quality check (a table or a column):
 * 1. checks the connection (users service) and the table/column (warehouse service);
 * 2. opens an Inspector conversation with the agent service, sends the
 *    checklist prompt, and re-prompts up to `fixAttempts` times when the reply
 *    is malformed;
 * 3. maps findings to catalog issues and saves them (one transaction);
 * all within `timeoutMs`. A failed or timed-out check saves nothing, and the
 * agent session is always closed.
 */
import { ConversationAbortedError, type AgentClient, type AgentConversation } from "./agent-client.ts";
import type { EvaluationLimits } from "./config.ts";
import { HttpError, notFound } from "./http.ts";
import { parseReply } from "./parse-reply.ts";
import { buildEvaluationPrompt, buildFixPrompt } from "./prompt.ts";
import type { QualityRepository } from "./quality-repository.ts";
import { statusOf, toIssues, type Finding } from "./scoring.ts";
import type { ColumnResult, EvaluationResult, EvaluationTarget, WarehouseColumn } from "./types.ts";
import type { UsersClient } from "./users-client.ts";
import type { WarehouseClient } from "./warehouse-client.ts";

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

/**
 * True for Postgres URIs.
 * @param address - Connection address.
 */
function isPostgres(address: string): boolean {
  return /^postgres(ql)?:\/\//i.test(address.trim());
}

/**
 * Talks to the agent until it returns a valid reply for the columns.
 * @param conversation - Open Inspector conversation.
 * @param target - Schema and table.
 * @param columns - Columns to check.
 * @param fixAttempts - How many fix-up re-prompts are allowed.
 * @param signal - Aborts the conversation (timeout).
 */
async function askAgent(
  conversation: AgentConversation,
  target: EvaluationTarget,
  columns: readonly WarehouseColumn[],
  fixAttempts: number,
  signal: AbortSignal,
): Promise<Map<string, Finding[]>> {
  const names = columns.map((column) => column.name);
  let reply = await conversation.send(buildEvaluationPrompt({ schema: target.schema, table: target.table, columns }), signal);
  for (let attempt = 0; ; attempt += 1) {
    const parsed = parseReply(reply, names);
    if (parsed.ok) return parsed.columns;
    if (attempt >= fixAttempts) {
      throw new HttpError(
        502,
        "agent_output_invalid",
        `The agent's reply could not be used after ${String(fixAttempts)} fix attempts: ${parsed.errors.slice(0, 3).join(" ")}`,
      );
    }
    reply = await conversation.send(buildFixPrompt(parsed.errors), signal);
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
      let conversation: AgentConversation | null = null;

      try {
        // 1. Connection and target checks.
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

        // 2. Ask the agent.
        conversation = await deps.agent.startConversation(connection.id, controller.signal);
        const findings = await askAgent(conversation, target, columns, deps.limits.fixAttempts, controller.signal);

        // 3. Score and save.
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
        return {
          warehouseConnectionId: connection.id,
          schema: target.schema,
          table: target.table,
          evaluatedAt: evaluatedAt.toISOString(),
          columns: results,
        };
      } catch (error) {
        if (error instanceof ConversationAbortedError || controller.signal.aborted) {
          throw new HttpError(
            504,
            "evaluation_timeout",
            `The check did not finish within ${String(Math.round(deps.limits.timeoutMs / 1000))} seconds`,
          );
        }
        throw error;
      } finally {
        clearTimeout(timer);
        running.delete(key);
        await conversation?.close();
      }
    },

    abortAll() {
      for (const controller of running.values()) controller.abort();
    },
  };
}

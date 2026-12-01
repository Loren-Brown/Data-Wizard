/**
 * Runs one fix:
 * 1. guards: one fix at a time per connection, and no fix while a draft is pending;
 * 2. looks up the connection (users service), the original table and a sample
 *    (warehouse service), its active issues (data quality service), and the
 *    current virtual versions;
 * 3. asks the transformer for virtual tables, then parses, validates,
 *    compiles, and checks the reply (warehouse service). Any errors go back to
 *    the agent, up to `fixAttempts` times;
 * 4. saves the result as a draft.
 * All within `timeoutMs`. A failed or timed-out fix saves nothing, and the
 * agent session is always closed.
 */
import { ConversationAbortedError, type AgentClient, type AgentConversation } from "../clients/agent-client.ts";
import type { DataQualityClient } from "../clients/data-quality-client.ts";
import type { UsersClient } from "../clients/users-client.ts";
import type { WarehouseClient } from "../clients/warehouse-client.ts";
import type { FixLimits } from "../config.ts";
import { HttpError, notFound } from "../http.ts";
import { buildFixPrompt, buildRepairPrompt } from "../prompts/build-prompt.ts";
import type { MacroDefinition } from "../prompts/macro-catalog.ts";
import { buildOutputSchema } from "../prompts/output-schema.ts";
import type { TransformRepository } from "../storage/transform-repository.ts";
import type { ChangeSet, ColumnIssues, CurrentVersion, FixTarget, NewVersion, WarehouseDescription, WarehouseTable } from "../types.ts";
import { tableKey } from "../compile/compiler.ts";
import { parseReply, type Reply } from "./parse-reply.ts";
import { toChangeSet } from "./present.ts";
import { validateReply, type CompiledTable } from "./validate-reply.ts";

/** What the fixer needs. */
export interface FixerDeps {
  users: UsersClient;
  warehouse: WarehouseClient;
  dataQuality: DataQualityClient;
  agent: AgentClient;
  repository: TransformRepository;
  limits: FixLimits;
  macros: readonly MacroDefinition[];
  /** Current time; tests may inject a fixed clock. */
  now?: () => Date;
  /** Logs one line per fix. */
  logInfo?: (message: string) => void;
}

/** Runs fixes. */
export interface Fixer {
  /**
   * Fixes a table or column and saves the result as a draft.
   * @throws {HttpError} See the API's error list.
   */
  fix(target: FixTarget): Promise<ChangeSet>;
  /** Aborts every running fix (shutdown). */
  abortAll(): void;
}

/** A reply that passed every check. */
interface AcceptedReply {
  reply: Reply;
  tables: CompiledTable[];
  columns: Map<string, { name: string; type: string }[]>;
  attempts: number;
}

/**
 * True for Postgres URIs.
 * @param address - Connection address.
 */
function isPostgres(address: string): boolean {
  return /^postgres(ql)?:\/\//i.test(address.trim());
}

/**
 * Finds the target table in the description.
 * @param description - Original warehouse.
 * @param target - Fix target.
 */
function findTable(description: WarehouseDescription, target: FixTarget): WarehouseTable | undefined {
  return description.schemas.find((schema) => schema.name === target.schema)?.tables.find((table) => table.name === target.table);
}

/**
 * Creates the fixer.
 * @param deps - Clients, repository, limits, macros, clock, logger.
 */
export function createFixer(deps: FixerDeps): Fixer {
  const now = deps.now ?? (() => new Date());
  const logInfo = deps.logInfo ?? ((message: string) => {
    console.log(message);
  });
  const macrosByName = new Map(deps.macros.map((macro) => [macro.name, macro]));
  // Fixes running now, by connection; used to refuse a second one and to abort on shutdown.
  const running = new Map<string, AbortController>();

  /**
   * Talks to the agent until a reply parses, validates, compiles, and checks.
   * @param conversation - Open transformer conversation.
   * @param prompt - The fix prompt.
   * @param context - What replies are checked against.
   * @param context.target - Fix target.
   * @param context.connectionId - Connection.
   * @param context.description - Original warehouse.
   * @param context.current - Current applied versions.
   * @param signal - Aborts the conversation.
   */
  async function askAgent(
    conversation: AgentConversation,
    prompt: string,
    context: { target: FixTarget; connectionId: string; description: WarehouseDescription; current: CurrentVersion[] },
    signal: AbortSignal,
  ): Promise<AcceptedReply> {
    let message = prompt;
    for (let attempt = 0; ; attempt += 1) {
      const answer = await conversation.send(message, signal);
      const errors = await checkReply(answer.text, context);
      if (!Array.isArray(errors)) return { ...errors, attempts: attempt + 1 };
      if (attempt >= deps.limits.fixAttempts) {
        throw new HttpError(
          502,
          "transform_invalid",
          `The agent's transform still failed after ${String(deps.limits.fixAttempts)} fix attempts: ${errors.slice(0, 3).join(" ")}`,
        );
      }
      message = buildRepairPrompt(errors);
    }
  }

  /**
   * Parses, validates, compiles, and checks one reply.
   * @param text - The agent's final text.
   * @param context - Target, connection, description, current versions.
   * @param context.target - Fix target.
   * @param context.connectionId - Connection.
   * @param context.description - Original warehouse.
   * @param context.current - Current applied versions.
   * @returns The accepted reply, or the errors to send back.
   */
  async function checkReply(
    text: string,
    context: { target: FixTarget; connectionId: string; description: WarehouseDescription; current: CurrentVersion[] },
  ): Promise<Omit<AcceptedReply, "attempts"> | string[]> {
    const parsed = parseReply(text, deps.limits.maxSqlChars);
    if (!parsed.ok) return parsed.errors;
    const validated = validateReply(parsed.reply, context.target, context.description, context.current, macrosByName);
    if (!validated.ok) return validated.errors;

    const results = await deps.warehouse.check(
      context.connectionId,
      validated.tables.map((table) => ({ name: table.key, sql: table.compiledSql })),
      deps.limits.checkRows,
    );
    const errors: string[] = [];
    const columns = new Map<string, { name: string; type: string }[]>();
    for (const [index, result] of results.entries()) {
      const table = validated.tables[index];
      if (table === undefined) continue;
      if (!result.ok) {
        errors.push(`${table.key}: ${result.error ?? "the query failed"}${table.dependent ? " (this virtual table uses a table you changed)" : ""}`);
        continue;
      }
      columns.set(table.key, result.columns ?? []);
    }
    for (const table of parsed.reply.tables) {
      const output = columns.get(tableKey(table.schema, table.name));
      const missing = output === undefined ? [] : table.primaryKey.filter((column) => !output.some((c) => c.name === column));
      if (missing.length > 0) errors.push(`${table.schema}.${table.name}: primaryKey column(s) ${missing.join(", ")} are not in the query's output.`);
    }
    return errors.length > 0 ? errors : { reply: parsed.reply, tables: validated.tables, columns };
  }

  return {
    async fix(target) {
      const key = target.warehouseConnectionId;
      if (running.has(key)) throw new HttpError(409, "fix_in_progress", "A fix is already running for this warehouse");
      const controller = new AbortController();
      running.set(key, controller);
      const timer = setTimeout(() => {
        controller.abort();
      }, deps.limits.timeoutMs);
      const started = performance.now();
      const label = `${target.schema}.${target.table}${target.column === undefined ? "" : `.${target.column}`}`;
      let conversation: AgentConversation | null = null;

      try {
        // 1. Guards and lookups.
        const connection = await deps.users.getConnection(target.warehouseConnectionId);
        if (!connection) throw notFound("Warehouse connection");
        if (!isPostgres(connection.address)) throw new HttpError(422, "warehouse_not_supported", "Only Postgres warehouses are supported");
        if ((await deps.repository.getDraft(connection.id)) !== null) {
          throw new HttpError(409, "draft_pending", "This warehouse already has a draft: approve or roll it back first");
        }
        const description = await deps.warehouse.describe(connection.id);
        const table = description === null ? undefined : findTable(description, target);
        if (description === null || table === undefined) throw notFound(`Table ${target.schema}.${target.table}`);
        if (target.column !== undefined && !table.columns.some((column) => column.name === target.column)) throw notFound(`Column ${target.column}`);

        const allIssues = await deps.dataQuality.activeIssues(connection.id, target.schema, target.table);
        const issues: ColumnIssues[] = target.column === undefined ? allIssues : allIssues.filter((entry) => entry.column === target.column);
        if (issues.length === 0) throw new HttpError(422, "no_issues", "There are no active data quality issues to fix here. Run Evaluate first.");

        const current = await deps.repository.currentVersions(connection.id, false);
        const currentTarget = current.find((version) => version.schema === target.schema && version.table === target.table);
        const sample = (await deps.warehouse.sample(connection.id, target.schema, target.table, deps.limits.sampleRows)) ?? [];

        // 2. Ask the agent, re-prompting with errors until the reply checks out.
        const prompt = buildFixPrompt({
          target,
          issues,
          table,
          currentTemplate: currentTarget?.sqlTemplate ?? null,
          sample,
          valueChars: deps.limits.sampleValueChars,
          description,
          virtualTables: current,
          macros: deps.macros,
        });
        conversation = await deps.agent.startConversation(connection.id, controller.signal, buildOutputSchema());
        const accepted = await askAgent(conversation, prompt, { target, connectionId: connection.id, description, current }, controller.signal);

        // 3. Save the draft.
        const compiledByKey = new Map(accepted.tables.map((entry) => [entry.key, entry.compiledSql]));
        const tables: NewVersion[] = accepted.reply.tables.map((replyTable) => {
          const tableKeyValue = tableKey(replyTable.schema, replyTable.name);
          return {
            schema: replyTable.schema,
            table: replyTable.name,
            mode: replyTable.mode,
            sqlTemplate: replyTable.sql,
            compiledSql: compiledByKey.get(tableKeyValue) ?? "",
            columns: accepted.columns.get(tableKeyValue) ?? [],
            primaryKey: replyTable.primaryKey,
          };
        });
        const saved = await deps.repository.saveDraft(
          {
            userId: connection.userId,
            connectionId: connection.id,
            target,
            issueIds: [...new Set(issues.flatMap((entry) => entry.issues.map((issue) => issue.issueId)))],
            summary: accepted.reply.summary,
            tables,
          },
          now(),
        );
        logInfo(
          `[transform] fix ${label}: draft with ${String(tables.length)} table(s) in ${((performance.now() - started) / 1000).toFixed(1)} s, ${String(accepted.attempts)} attempt(s)`,
        );
        return toChangeSet(saved);
      } catch (caught) {
        let error = caught;
        if (caught instanceof ConversationAbortedError || controller.signal.aborted) {
          error = new HttpError(504, "fix_timeout", `The fix did not finish within ${String(Math.round(deps.limits.timeoutMs / 1000))} seconds`);
        }
        const code = error instanceof HttpError ? error.code : "internal_error";
        logInfo(`[transform] fix ${label}: failed (${code}) after ${((performance.now() - started) / 1000).toFixed(1)} s`);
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

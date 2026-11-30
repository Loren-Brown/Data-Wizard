/**
 * Runs the agent's `getData` queries against a warehouse with Bun.sql.
 *
 * Safety layers (the query text comes from the model):
 * 1. The query is wrapped as `SELECT * FROM (<query>) AS q LIMIT $1`. Only a
 *    single SELECT / VALUES / TABLE query fits in a subquery; Postgres also
 *    rejects data-modifying CTEs there. The bound parameter means the
 *    extended protocol is used, which refuses multi-statement text.
 * 2. It runs in a READ ONLY transaction with `SET LOCAL statement_timeout`.
 * 3. At most `rowLimit` rows are returned (one extra is read to detect more).
 * Connection errors are reported without the address (it may hold credentials).
 */
import { SQL } from "bun";

/** Connections per warehouse address. */
const POOL_MAX = 2;
/** Seconds an idle warehouse connection stays open. */
const POOL_IDLE_SECONDS = 30;

/** Rows from one query. */
export interface QueryResult {
  /** Column names, from the first row (empty when there are no rows). */
  columns: string[];
  rows: Record<string, unknown>[];
  /** True when the query had more rows than the limit. */
  truncated: boolean;
}

/** A failed query. The message is safe to show to the model and the user. */
export class QueryError extends Error {
  constructor(message: string) {
    super(message);
    this.name = "QueryError";
  }
}

/** Runs read-only queries. */
export interface SqlRunner {
  /**
   * Runs one read-only query.
   * @param address - Warehouse Postgres URI.
   * @param query - SQL text from the model.
   * @throws {QueryError} When the query is rejected, fails, or times out.
   */
  query(address: string, query: string): Promise<QueryResult>;
  /** Closes every warehouse connection. */
  close(): Promise<void>;
}

/** Options for {@link createSqlRunner}. */
export interface SqlRunnerOptions {
  /** Most rows returned. */
  rowLimit: number;
  /** Longest a query may run. */
  statementTimeoutMs: number;
  /** How long to wait for a connection. */
  connectTimeoutMs: number;
}

/**
 * Prepares model SQL for wrapping: trims it and removes trailing semicolons.
 * @param query - SQL text.
 * @throws {QueryError} When nothing is left.
 */
export function cleanQuery(query: string): string {
  const cleaned = query.trim().replace(/[;\s]+$/, "");
  if (cleaned === "") throw new QueryError("Query failed: the query is empty");
  return cleaned;
}

/**
 * Wraps a query so only a single read query can run, with a bound row limit.
 * The newlines keep a trailing `--` comment in the query from hiding the
 * closing parenthesis.
 * @param query - Cleaned SQL text.
 */
export function wrapQuery(query: string): string {
  return `SELECT * FROM (\n${query}\n) AS q LIMIT $1`;
}

/**
 * Turns a Bun.sql error into a message for the model, never including the address.
 * @param error - Anything thrown by Bun.sql.
 */
function toQueryError(error: unknown): QueryError {
  const { code, errno, message } = (error ?? {}) as { code?: unknown; errno?: unknown; message?: unknown };
  if (errno === "57014") return new QueryError("Query failed: it ran longer than the time limit and was cancelled");
  if (typeof code === "string" && code.startsWith("ERR_POSTGRES_CONNECTION")) {
    return new QueryError("Query failed: the warehouse can't be reached");
  }
  // Server errors (a SQLSTATE in errno) carry Postgres's own message, which
  // describes the query, not the connection.
  if (typeof errno === "string" && typeof message === "string") return new QueryError(`Query failed: ${message}`);
  return new QueryError("Query failed: the warehouse returned an error");
}

/**
 * Creates a runner that keeps one small connection pool per warehouse address.
 * @param options - Row limit and timeouts.
 */
export function createSqlRunner(options: SqlRunnerOptions): SqlRunner {
  const clients = new Map<string, SQL>();

  /**
   * Returns the cached client for an address, creating it if needed.
   * @param address - Postgres URI.
   */
  function clientFor(address: string): SQL {
    let client = clients.get(address);
    if (client === undefined) {
      try {
        client = new SQL(address, {
          max: POOL_MAX,
          idleTimeout: POOL_IDLE_SECONDS,
          // Bun.sql takes seconds; round up so a sub-second setting still waits.
          connectionTimeout: Math.max(1, Math.ceil(options.connectTimeoutMs / 1000)),
        });
      } catch {
        throw new QueryError("Query failed: the warehouse address is invalid");
      }
      clients.set(address, client);
    }
    return client;
  }

  return {
    async query(address, query) {
      const wrapped = wrapQuery(cleanQuery(query));
      try {
        const rows = await clientFor(address).begin("read only", async (tx) => {
          // SET can't take bind parameters; the value is a validated integer from config.
          await tx.unsafe(`SET LOCAL statement_timeout = ${String(Math.trunc(options.statementTimeoutMs))}`);
          const result: Record<string, unknown>[] = await tx.unsafe(wrapped, [options.rowLimit + 1]);
          return result;
        });
        const truncated = rows.length > options.rowLimit;
        const kept = truncated ? rows.slice(0, options.rowLimit) : [...rows];
        return { columns: Object.keys(kept[0] ?? {}), rows: kept, truncated };
      } catch (error) {
        if (error instanceof QueryError) throw error;
        throw toQueryError(error);
      }
    },

    async close() {
      const all = [...clients.values()];
      clients.clear();
      await Promise.all(all.map((client) => client.close()));
    },
  };
}

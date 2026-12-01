/**
 * WarehouseGateway implemented with Bun's built-in Postgres client (Bun.sql).
 *
 * Safety model:
 * - Every query runs inside a READ ONLY transaction with a statement timeout.
 * - Only catalog queries and one sample SELECT are ever run.
 * - Request text is never put into SQL. Schema and table names are bound
 *   parameters in the catalog lookup; the sample SELECT uses the names the
 *   catalog returned, quoted by `quoteIdentifier`, and binds the limit.
 * - Error messages never include the address (it may hold credentials).
 */
import { SQL, type TransactionSQL } from "bun";
import type { WarehouseLimits } from "../config.ts";
import { HttpError } from "../http.ts";
import type { CheckQuery, CheckResult, Column, SampleRows, Schema } from "../types.ts";
import type { TableRef, WarehouseGateway } from "./warehouse-gateway.ts";

/** Connections per warehouse address. */
const POOL_MAX = 2;
/** Seconds an idle warehouse connection stays open. */
const POOL_IDLE_SECONDS = 30;

/**
 * Catalog filter shared by both queries: tables, partitioned tables, views,
 * materialized views, and foreign tables the role can read, outside system
 * schemas. Expects `n` (pg_namespace) and `c` (pg_class) in scope.
 */
const READABLE_RELATIONS = `
  c.relkind IN ('r', 'p', 'v', 'm', 'f')
  AND left(n.nspname, 3) <> 'pg_'
  AND n.nspname <> 'information_schema'
  AND has_schema_privilege(n.oid, 'USAGE')
  AND has_table_privilege(c.oid, 'SELECT')`;

/** Every readable column, one row per column (or one row for a column-less table). */
const DESCRIBE_QUERY = `
  SELECT n.nspname AS schema_name,
         c.relname AS table_name,
         CASE WHEN c.relkind IN ('v', 'm') THEN 'view' ELSE 'table' END AS kind,
         a.attname AS column_name,
         format_type(a.atttypid, a.atttypmod) AS data_type,
         NOT a.attnotnull AS nullable,
         EXISTS (
           SELECT 1 FROM pg_index i
           WHERE i.indrelid = c.oid AND i.indisprimary AND a.attnum = ANY (i.indkey)
         ) AS primary_key
  FROM pg_class c
  JOIN pg_namespace n ON n.oid = c.relnamespace
  LEFT JOIN pg_attribute a ON a.attrelid = c.oid AND a.attnum > 0 AND NOT a.attisdropped
  WHERE ${READABLE_RELATIONS}
  ORDER BY n.nspname, c.relname, a.attnum`;

/** Catalog names and columns of one readable relation ($1 schema, $2 table). */
const TABLE_COLUMNS_QUERY = `
  SELECT n.nspname AS schema_name, c.relname AS table_name, a.attname AS column_name
  FROM pg_class c
  JOIN pg_namespace n ON n.oid = c.relnamespace
  LEFT JOIN pg_attribute a ON a.attrelid = c.oid AND a.attnum > 0 AND NOT a.attisdropped
  WHERE n.nspname = $1 AND c.relname = $2 AND ${READABLE_RELATIONS}
  ORDER BY a.attnum`;

/** One row of {@link DESCRIBE_QUERY}. */
interface DescribeRow {
  schema_name: string;
  table_name: string;
  kind: "table" | "view";
  column_name: string | null;
  data_type: string | null;
  nullable: boolean | null;
  primary_key: boolean;
}

/** One row of {@link TABLE_COLUMNS_QUERY}. */
interface TableColumnRow {
  schema_name: string;
  table_name: string;
  column_name: string | null;
}

/**
 * Quotes a Postgres identifier: doubles embedded `"` and wraps the name in `"`.
 * @param name - Raw identifier, e.g. a table name from the catalog.
 */
export function quoteIdentifier(name: string): string {
  return `"${name.replaceAll('"', '""')}"`;
}

/** Reasons for Bun.sql connection error codes. */
const CONNECTION_REASONS: Record<string, string> = {
  ERR_POSTGRES_CONNECTION_REFUSED: "connection refused",
  ERR_POSTGRES_CONNECTION_TIMEOUT: "connection timed out",
  ECONNREFUSED: "connection refused",
};

/** Reasons for server errors (SQLSTATE) that mean "can't use this warehouse". */
const SQLSTATE_REASONS: Record<string, string> = {
  "3D000": "database does not exist",
  "28000": "login rejected",
  "28P01": "login rejected",
  "57014": "query timed out",
  "57P01": "server shut down",
  "57P03": "server is not accepting connections",
  "53300": "too many connections",
};

/**
 * Maps a Bun.sql error to `502 warehouse_unavailable` when it means the
 * warehouse can't be reached or used. The raw message is dropped.
 * @param error - Anything thrown by Bun.sql.
 * @returns The HTTP error, or `null` for errors that should become a 500.
 */
export function toWarehouseError(error: unknown): HttpError | null {
  if (!(error instanceof Error)) return null;
  const { code, errno } = error as { code?: unknown; errno?: unknown };
  let reason: string | undefined;
  if (typeof errno === "string") reason = SQLSTATE_REASONS[errno];
  if (reason === undefined && typeof code === "string") {
    reason = CONNECTION_REASONS[code];
    if (reason === undefined && code.startsWith("ERR_POSTGRES_CONNECTION")) reason = "connection failed";
    if (reason === undefined && code.startsWith("ERR_POSTGRES_") && code.includes("AUTH")) reason = "login rejected";
  }
  return reason === undefined ? null : new HttpError(502, "warehouse_unavailable", `Warehouse unavailable: ${reason}`);
}

/**
 * Runs work inside a READ ONLY transaction with a statement timeout.
 * @param sql - Client for one warehouse.
 * @param statementTimeoutMs - Longest any statement may run.
 * @param work - Queries to run on the transaction.
 */
export async function runReadOnly<T>(
  sql: SQL,
  statementTimeoutMs: number,
  work: (tx: TransactionSQL) => Promise<T>,
): Promise<T> {
  return sql.begin("read only", async (tx) => {
    // SET can't take bind parameters; the value is a validated integer from config.
    await tx.unsafe(`SET LOCAL statement_timeout = ${String(Math.trunc(statementTimeoutMs))}`);
    return work(tx);
  });
}

/**
 * Groups describe rows (sorted by schema, table, column position) into schemas.
 * @param rows - Rows of {@link DESCRIBE_QUERY}.
 */
function groupDescription(rows: DescribeRow[]): Schema[] {
  const schemas: Schema[] = [];
  for (const row of rows) {
    let schema = schemas.at(-1);
    if (schema?.name !== row.schema_name) {
      schema = { name: row.schema_name, tables: [] };
      schemas.push(schema);
    }
    let table = schema.tables.at(-1);
    if (table?.name !== row.table_name) {
      table = { name: row.table_name, kind: row.kind, columns: [] };
      schema.tables.push(table);
    }
    if (row.column_name !== null) {
      const column: Column = {
        name: row.column_name,
        type: row.data_type ?? "unknown",
        nullable: row.nullable ?? true,
        primaryKey: row.primary_key,
      };
      table.columns.push(column);
    }
  }
  return schemas;
}

/**
 * Wraps a caller's query as a subquery with a bound row limit. Only a single
 * SELECT / VALUES / TABLE fits in a subquery, and the bound parameter makes
 * Bun.sql use the extended protocol, which refuses multi-statement text.
 * @param sql - The query.
 */
export function wrapQuery(sql: string): string {
  return `SELECT * FROM (\n${sql}\n) AS q LIMIT $1`;
}

/**
 * A probe that always returns exactly one row, whose keys are the query's
 * column names (all null when the query has no rows).
 * @param sql - The query.
 */
function probeQuery(sql: string): string {
  return `SELECT x.* FROM (SELECT 1) AS one LEFT JOIN LATERAL (\n${sql}\n) AS x ON true LIMIT $1`;
}

/**
 * Reads the message of a Postgres error about the query itself (syntax,
 * unknown column, bad cast…), or `null` for anything else.
 * @param error - Anything thrown by Bun.sql.
 */
function queryErrorMessage(error: unknown): string | null {
  if (!(error instanceof Error) || toWarehouseError(error) !== null) return null;
  return typeof (error as { errno?: unknown }).errno === "string" ? error.message : null;
}

/** Counts checks, so each prepared statement gets a name no other check uses. */
let checkCounter = 0;

/**
 * Checks one query inside an open read-only transaction. The caller wraps it
 * in a savepoint.
 * @param tx - Transaction.
 * @param query - Named query.
 * @param trialRows - Rows read on trial.
 */
async function checkOne(tx: TransactionSQL, query: CheckQuery, trialRows: number): Promise<CheckResult> {
  // 1. Probe first: one row whose keys are the column names. Being a bound,
  //    wrapped query, it also proves the text is a single SELECT before PREPARE.
  const probe = (await tx.unsafe(probeQuery(query.sql), [1])) as Record<string, unknown>[];
  const names = Object.keys(probe[0] ?? {});

  // 2. Column types without reading data. Prepared statements belong to the
  //    session, not the transaction, so this one is always deallocated.
  checkCounter += 1;
  const statement = `dw_check_${String(process.pid)}_${String(checkCounter)}`;
  await tx.unsafe(`PREPARE ${statement} AS ${query.sql}`);
  let types: string[];
  try {
    const rows = (await tx.unsafe(
      "SELECT result_types::text[] AS types FROM pg_prepared_statements WHERE name = $1",
      [statement],
    )) as { types: string[] }[];
    types = rows[0]?.types ?? [];
  } finally {
    await tx.unsafe(`DEALLOCATE ${statement}`);
  }
  if (types.length !== names.length) {
    return { name: query.name, ok: false, error: "Two or more output columns have the same name; give every column a unique alias." };
  }

  // 3. A trial read catches errors that only happen on data (e.g. a bad cast).
  await tx.unsafe(wrapQuery(query.sql), [trialRows]);
  return { name: query.name, ok: true, columns: names.map((name, index) => ({ name, type: types[index] ?? "unknown" })) };
}

/**
 * Creates the Bun.sql gateway. Clients are created per address on first use
 * and reused; `close()` closes them all.
 * @param limits - Connect and statement timeouts.
 */
export function createSqlWarehouseGateway(limits: WarehouseLimits): WarehouseGateway {
  const clients = new Map<string, SQL>();

  /**
   * Returns the cached client for an address, creating it if needed.
   * @param address - Postgres URI.
   * @throws {HttpError} `502` when Bun.sql rejects the address.
   */
  function clientFor(address: string): SQL {
    let client = clients.get(address);
    if (client === undefined) {
      try {
        client = new SQL(address, {
          max: POOL_MAX,
          idleTimeout: POOL_IDLE_SECONDS,
          // Bun.sql takes seconds; round up so a sub-second setting still waits.
          connectionTimeout: Math.max(1, Math.ceil(limits.connectTimeoutMs / 1000)),
        });
      } catch {
        throw new HttpError(502, "warehouse_unavailable", "Warehouse unavailable: invalid address");
      }
      clients.set(address, client);
    }
    return client;
  }

  /**
   * Runs read-only work against a warehouse, mapping connection failures to 502.
   * @param address - Postgres URI.
   * @param work - Queries to run.
   */
  async function withWarehouse<T>(address: string, work: (tx: TransactionSQL) => Promise<T>): Promise<T> {
    try {
      return await runReadOnly(clientFor(address), limits.statementTimeoutMs, work);
    } catch (error) {
      if (error instanceof HttpError) throw error;
      throw toWarehouseError(error) ?? error;
    }
  }

  return {
    describe(address) {
      return withWarehouse(address, async (tx) => groupDescription((await tx.unsafe(DESCRIBE_QUERY)) as DescribeRow[]));
    },

    sample(address, ref: TableRef, limit) {
      return withWarehouse(address, async (tx): Promise<SampleRows | null> => {
        const catalog = (await tx.unsafe(TABLE_COLUMNS_QUERY, [ref.schema, ref.table])) as TableColumnRow[];
        const first = catalog[0];
        if (first === undefined) return null;

        const columns = catalog.flatMap((row) => (row.column_name === null ? [] : [row.column_name]));
        // Names come from the catalog, never the request, and are quoted.
        const select = columns.map(quoteIdentifier).join(", ");
        const from = `${quoteIdentifier(first.schema_name)}.${quoteIdentifier(first.table_name)}`;
        const rows = (await tx.unsafe(`SELECT ${select} FROM ${from} LIMIT $1`, [limit])) as Record<string, unknown>[];
        return { columns, rows: [...rows] };
      });
    },

    async query(address, sql, limit) {
      try {
        return await withWarehouse(address, async (tx) => [...((await tx.unsafe(wrapQuery(sql), [limit])) as Record<string, unknown>[])]);
      } catch (error) {
        const message = queryErrorMessage(error);
        if (message !== null) throw new HttpError(422, "virtual_query_failed", `The virtual table's query failed: ${message}`);
        throw error;
      }
    },

    check(address, queries, trialRows) {
      return withWarehouse(address, async (tx) => {
        const results: CheckResult[] = [];
        for (const query of queries) {
          await tx.unsafe("SAVEPOINT dw_check");
          try {
            results.push(await checkOne(tx, query, trialRows));
            await tx.unsafe("RELEASE SAVEPOINT dw_check");
          } catch (error) {
            // Undo the failed query so the transaction can go on with the next one.
            await tx.unsafe("ROLLBACK TO SAVEPOINT dw_check");
            const message = queryErrorMessage(error);
            if (message === null) throw error;
            results.push({ name: query.name, ok: false, error: message });
          }
        }
        return results;
      });
    },

    async close() {
      const open = [...clients.values()];
      clients.clear();
      await Promise.all(open.map((client) => client.close()));
    },
  };
}

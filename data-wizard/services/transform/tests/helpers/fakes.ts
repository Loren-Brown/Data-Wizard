/** Test doubles: fixed data and fake users, warehouse, and data quality clients. */
import type { DataQualityClient } from "../../src/clients/data-quality-client.ts";
import type { UsersClient } from "../../src/clients/users-client.ts";
import type { WarehouseClient } from "../../src/clients/warehouse-client.ts";
import { HttpError } from "../../src/http.ts";
import type {
  CheckQuery,
  CheckResult,
  ColumnIssues,
  Connection,
  CurrentVersion,
  SampleRow,
  WarehouseDescription,
  WarehouseTable,
} from "../../src/types.ts";

/** The connection owner. */
export const OWNER_ID = "00000000-0000-4000-8000-000000000001";

/** A Postgres connection. */
export const CONNECTION: Connection = {
  id: "00000000-0000-4000-8000-0000000000c1",
  userId: OWNER_ID,
  name: "Demo Warehouse",
  environment: "demo",
  address: "postgresql://admin@127.0.0.1:5432/demo-warehouse",
};

/** A connection the service can't fix. */
export const MYSQL_CONNECTION: Connection = { ...CONNECTION, id: "00000000-0000-4000-8000-0000000000c3", address: "mysql://x" };

/** employee.messy: the table the tests fix. */
export const MESSY_TABLE: WarehouseTable = {
  name: "messy",
  kind: "table",
  columns: [
    { name: "employee_id", type: "integer", nullable: false, primaryKey: true },
    { name: "status", type: "text", nullable: true, primaryKey: false },
    { name: "email", type: "text", nullable: true, primaryKey: false },
    { name: "skills", type: "text", nullable: true, primaryKey: false },
  ],
};

/** A small warehouse: employee.messy, employee.zones, and movie.movies. */
export const DESCRIPTION: WarehouseDescription = {
  schemas: [
    {
      name: "employee",
      tables: [MESSY_TABLE, { name: "zones", kind: "table", columns: [{ name: "zone_id", type: "integer", nullable: false, primaryKey: true }] }],
    },
    { name: "movie", tables: [{ name: "movies", kind: "table", columns: [{ name: "movie_id", type: "integer", nullable: false, primaryKey: true }] }] },
  ],
};

/** Sample rows of employee.messy. */
export const MESSY_SAMPLE: SampleRow[] = [
  { employee_id: 1, status: "Active", email: "ana@example.com", skills: "sql, python" },
  { employee_id: 2, status: "active", email: "BOB@example.com", skills: "excel" },
];

/** The active issues of employee.messy.status. */
export const STATUS_ISSUES: ColumnIssues[] = [
  {
    column: "status",
    issues: [
      {
        issueId: "status_synonymous_values",
        name: "Duplicate states",
        description: "Several distinct values seem to mean the same state.",
        weight: 1.5,
        attributes: { groups: [["Active", "active"]] },
      },
    ],
  },
];

/**
 * Builds a current virtual version (applied unless overridden).
 * @param overrides - Fields to change.
 */
export function currentVersion(overrides: Partial<CurrentVersion> = {}): CurrentVersion {
  return {
    id: "00000000-0000-4000-8000-0000000000f1",
    changeSetId: "00000000-0000-4000-8000-0000000000e1",
    connectionId: CONNECTION.id,
    schema: "employee",
    table: "messy",
    mode: "replace",
    version: 1,
    sqlTemplate: "SELECT t.employee_id, initcap(t.status) AS status FROM {{ source('employee', 'messy') }} AS t",
    compiledSql: 'SELECT t.employee_id, initcap(t.status) AS status FROM "employee"."messy" AS t',
    columns: [
      { name: "employee_id", type: "integer" },
      { name: "status", type: "text" },
    ],
    primaryKey: ["employee_id"],
    createdAt: new Date("2026-11-30T08:00:00.000Z"),
    changeSetStatus: "applied",
    ...overrides,
  };
}

/** Users client fake. */
export interface FakeUsersClient extends UsersClient {
  down: boolean;
}

/** Creates a users client fake knowing CONNECTION and MYSQL_CONNECTION. */
export function createFakeUsersClient(): FakeUsersClient {
  const connections = new Map([CONNECTION, MYSQL_CONNECTION].map((c) => [c.id, c]));
  const fake: FakeUsersClient = {
    down: false,
    ping: () => Promise.resolve(!fake.down),
    getConnection(id) {
      if (fake.down) return Promise.reject(new HttpError(502, "users_service_unavailable", "Users service unavailable: no response"));
      return Promise.resolve(connections.get(id) ?? null);
    },
  };
  return fake;
}

/** Warehouse client fake. */
export interface FakeWarehouseClient extends WarehouseClient {
  down: boolean;
  /** Every check request, in order. */
  checks: CheckQuery[][];
  /**
   * Decides a check result per query (default: ok with two columns). Return a
   * string to fail the query with that Postgres message.
   */
  checkResult: (query: CheckQuery) => CheckResult | string;
  sampleCalls: number;
}

/** Creates a warehouse client fake that describes every connection as DESCRIPTION. */
export function createFakeWarehouseClient(): FakeWarehouseClient {
  /**
   * Fails when the fake is down.
   * @param fake - The fake.
   */
  const guard = (fake: FakeWarehouseClient): void => {
    if (fake.down) throw new HttpError(502, "warehouse_service_unavailable", "Warehouse service unavailable: no response");
  };
  const fake: FakeWarehouseClient = {
    down: false,
    checks: [],
    sampleCalls: 0,
    checkResult: (query) => ({
      name: query.name,
      ok: true,
      columns: [
        { name: "employee_id", type: "integer" },
        { name: "status", type: "text" },
      ],
    }),
    ping: () => Promise.resolve(!fake.down),
    async describe() {
      guard(fake);
      return Promise.resolve(structuredClone(DESCRIPTION));
    },
    async sample(_id, schema, table) {
      guard(fake);
      fake.sampleCalls += 1;
      return Promise.resolve(schema === "employee" && table === "messy" ? structuredClone(MESSY_SAMPLE) : []);
    },
    async check(_id, queries) {
      guard(fake);
      fake.checks.push([...queries]);
      return Promise.resolve(
        queries.map((query) => {
          const result = fake.checkResult(query);
          return typeof result === "string" ? { name: query.name, ok: false, error: result } : result;
        }),
      );
    },
  };
  return fake;
}

/** Data quality client fake. */
export interface FakeDataQualityClient extends DataQualityClient {
  down: boolean;
  /** Active issues per `schema.table`. */
  issues: Map<string, ColumnIssues[]>;
}

/** Creates a data quality client fake with STATUS_ISSUES on employee.messy. */
export function createFakeDataQualityClient(): FakeDataQualityClient {
  const fake: FakeDataQualityClient = {
    down: false,
    issues: new Map([["employee.messy", structuredClone(STATUS_ISSUES)]]),
    ping: () => Promise.resolve(!fake.down),
    activeIssues(_id, schema, table) {
      if (fake.down) {
        return Promise.reject(new HttpError(502, "data_quality_service_unavailable", "Data quality service unavailable: no response"));
      }
      return Promise.resolve(structuredClone(fake.issues.get(`${schema}.${table}`) ?? []));
    },
  };
  return fake;
}

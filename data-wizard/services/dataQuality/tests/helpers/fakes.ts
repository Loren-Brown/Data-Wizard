/** Test doubles: fixed data and fake users and warehouse clients. */
import { HttpError } from "../../src/http.ts";
import type { Connection, SampleRow, WarehouseDescription } from "../../src/types.ts";
import type { UsersClient } from "../../src/clients/users-client.ts";
import type { WarehouseClient } from "../../src/clients/warehouse-client.ts";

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

/** A connection the service can't check. */
export const MYSQL_CONNECTION: Connection = { ...CONNECTION, id: "00000000-0000-4000-8000-0000000000c3", address: "mysql://x" };

/** A small warehouse: employee.messy (3 columns) and a wide table. */
export const DESCRIPTION: WarehouseDescription = {
  schemas: [
    {
      name: "employee",
      tables: [
        {
          name: "messy",
          kind: "table",
          columns: [
            { name: "status", type: "text", nullable: true, primaryKey: false },
            { name: "email", type: "text", nullable: true, primaryKey: false },
            { name: "remote_work", type: "text", nullable: true, primaryKey: false },
          ],
        },
        {
          name: "wide",
          kind: "table",
          columns: Array.from({ length: 6 }, (_, i) => ({ name: `c${String(i)}`, type: "text", nullable: true, primaryKey: false })),
        },
      ],
    },
  ],
};

/** Sample rows for employee.messy (other tables sample as empty). */
export const MESSY_SAMPLE: SampleRow[] = [
  { status: "Active", email: "ana@example.com", remote_work: "TRUE" },
  { status: "active", email: "bob(at)example", remote_work: "FALSE" },
];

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
  /** Every sample request, in order. */
  sampleCalls: { connectionId: string; schema: string; table: string; rows: number }[];
  /** When true, `sample` answers `null` (the table vanished after describe). */
  sampleMissing: boolean;
}

/** Creates a warehouse client fake that describes every connection as DESCRIPTION. */
export function createFakeWarehouseClient(): FakeWarehouseClient {
  const fake: FakeWarehouseClient = {
    down: false,
    sampleCalls: [],
    sampleMissing: false,
    ping: () => Promise.resolve(!fake.down),
    sample(connectionId, schema, table, rows) {
      fake.sampleCalls.push({ connectionId, schema, table, rows });
      if (fake.sampleMissing) return Promise.resolve(null);
      return Promise.resolve(table === "messy" ? MESSY_SAMPLE.slice(0, rows) : []);
    },
    describe() {
      if (fake.down) {
        return Promise.reject(new HttpError(502, "warehouse_service_unavailable", "Warehouse service unavailable: no response"));
      }
      return Promise.resolve(DESCRIPTION);
    },
  };
  return fake;
}

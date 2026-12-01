/**
 * Test doubles: fixed data, fake users / warehouse clients, a fake SQL
 * runner, and a fake clock. Each fake records its calls.
 */
import { HttpError } from "../../src/http.ts";
import type { QueryResult, SqlRunner } from "../../src/sql-runner.ts";
import { QueryError } from "../../src/sql-runner.ts";
import type { AgentSecret, Connection, WarehouseDescription } from "../../src/types.ts";
import type { UsersClient } from "../../src/users-client.ts";
import type { WarehouseClient } from "../../src/warehouse-client.ts";

/** The seeded default user. */
export const LOREN_ID = "00000000-0000-4000-8000-000000000001";
/** A second user. */
export const SAM_ID = "00000000-0000-4000-8000-000000000002";

/** Loren's demo warehouse connection. */
export const CONNECTION: Connection = {
  id: "00000000-0000-4000-8000-0000000000c1",
  userId: LOREN_ID,
  name: "Demo Warehouse",
  environment: "demo",
  address: "postgresql://admin@127.0.0.1:5432/demo-warehouse",
};

/** Sam's warehouse connection (a different address). */
export const SAM_CONNECTION: Connection = {
  id: "00000000-0000-4000-8000-0000000000c2",
  userId: SAM_ID,
  name: "Sam's Warehouse",
  environment: "test",
  address: "postgresql://sam@127.0.0.1:5432/sams-warehouse",
};

/** A MySQL connection the agent can't use. */
export const MYSQL_CONNECTION: Connection = {
  id: "00000000-0000-4000-8000-0000000000c3",
  userId: LOREN_ID,
  name: "MySQL",
  environment: "test",
  address: "mysql://admin@127.0.0.1:3306/db",
};

/** Description of the demo warehouse (a small subset). */
export const DESCRIPTION: WarehouseDescription = {
  warehouseConnectionId: CONNECTION.id,
  name: CONNECTION.name,
  schemas: [
    {
      name: "movie",
      tables: [
        {
          name: "ratings",
          kind: "table",
          columns: [
            { name: "user_id", type: "integer", nullable: true, primaryKey: false },
            { name: "movie_id", type: "integer", nullable: true, primaryKey: false },
            { name: "rating", type: "numeric", nullable: true, primaryKey: false },
          ],
        },
      ],
    },
    {
      name: "Mixed Case",
      tables: [
        {
          name: "Odd Table",
          kind: "view",
          columns: [{ name: "Value", type: "text", nullable: false, primaryKey: false }],
        },
      ],
    },
  ],
};

/** Users client fake with editable data and a down switch. */
export interface FakeUsersClient extends UsersClient {
  connections: Map<string, Connection>;
  /** Saved secrets by user id. */
  secrets: Map<string, AgentSecret>;
  /** User ids whose saved key is unreadable (409). */
  unreadable: Set<string>;
  down: boolean;
  /** User ids passed to getAgentSecret, in order. */
  secretCalls: string[];
}

/** Creates a users client fake: Loren has the demo connection and a saved key. */
export function createFakeUsersClient(): FakeUsersClient {
  const fake: FakeUsersClient = {
    connections: new Map([CONNECTION, SAM_CONNECTION, MYSQL_CONNECTION].map((c) => [c.id, { ...c }])),
    secrets: new Map([
      [LOREN_ID, { model: "gpt-5", apiKey: "sk-loren-secret-key" }],
      [SAM_ID, { model: "gpt-5-mini", apiKey: "sk-sam-secret-key" }],
    ]),
    unreadable: new Set(),
    down: false,
    secretCalls: [],
    ping() {
      return Promise.resolve(!fake.down);
    },
    getConnection(connectionId) {
      if (fake.down) return Promise.reject(new HttpError(502, "users_service_unavailable", "Users service unavailable: no response"));
      const connection = fake.connections.get(connectionId);
      return Promise.resolve(connection ? { ...connection } : null);
    },
    getAgentSecret(userId) {
      fake.secretCalls.push(userId);
      if (fake.down) return Promise.reject(new HttpError(502, "users_service_unavailable", "Users service unavailable: no response"));
      if (fake.unreadable.has(userId)) {
        return Promise.reject(new HttpError(409, "agent_not_configured", "Your saved Open Router key can't be read."));
      }
      const secret = fake.secrets.get(userId);
      return Promise.resolve(secret ? { ...secret } : null);
    },
  };
  return fake;
}

/** Warehouse client fake that records describe calls. */
export interface FakeWarehouseClient extends WarehouseClient {
  describeCalls: string[];
  down: boolean;
}

/** Creates a warehouse client fake that describes every connection as {@link DESCRIPTION}. */
export function createFakeWarehouseClient(): FakeWarehouseClient {
  const fake: FakeWarehouseClient = {
    describeCalls: [],
    down: false,
    ping() {
      return Promise.resolve(!fake.down);
    },
    describe(connectionId) {
      fake.describeCalls.push(connectionId);
      if (fake.down) {
        return Promise.reject(new HttpError(502, "internal_error", "Warehouse service unavailable: no response"));
      }
      return Promise.resolve({ ...DESCRIPTION, warehouseConnectionId: connectionId });
    },
  };
  return fake;
}

/** SQL runner fake: answers every query with `result`, or throws `error`. */
export interface FakeSqlRunner extends SqlRunner {
  /** `[address, query]` pairs, in order. */
  calls: [string, string][];
  result: QueryResult;
  error: QueryError | null;
  closed: boolean;
}

/** Creates a SQL runner fake returning one row by default. */
export function createFakeSqlRunner(): FakeSqlRunner {
  const fake: FakeSqlRunner = {
    calls: [],
    result: { columns: ["count"], rows: [{ count: 42 }], truncated: false },
    error: null,
    closed: false,
    query(address, query) {
      fake.calls.push([address, query]);
      if (fake.error) return Promise.reject(fake.error);
      return Promise.resolve(fake.result);
    },
    close() {
      fake.closed = true;
      return Promise.resolve();
    },
  };
  return fake;
}

/** A clock tests can move forward. */
export interface FakeClock {
  now: () => number;
  advanceMinutes: (minutes: number) => void;
}

/** Creates a clock starting at a fixed time. */
export function createFakeClock(start = Date.parse("2026-11-29T22:00:00.000Z")): FakeClock {
  let time = start;
  return {
    now: () => time,
    advanceMinutes: (minutes) => {
      time += minutes * 60_000;
    },
  };
}

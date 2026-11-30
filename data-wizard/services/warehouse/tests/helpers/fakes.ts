/**
 * Unit-test fakes: an in-memory UsersClient and WarehouseGateway, plus
 * fixture data. Both fakes record calls and can be switched to fail.
 */
import { HttpError } from "../../src/http.ts";
import type { Connection, SampleRows, Schema } from "../../src/types.ts";
import type { UsersClient } from "../../src/clients/users-client.ts";
import type { TableRef, WarehouseGateway } from "../../src/gateway/warehouse-gateway.ts";

/** Seeded default user's id. */
export const LOREN_ID = "00000000-0000-4000-8000-000000000001";
/** A user with no connections. */
export const EMPTY_USER_ID = "00000000-0000-4000-8000-000000000002";
/** An id no fake knows about. */
export const UNKNOWN_ID = "00000000-0000-4000-8000-0000000000ff";

/** Loren's Postgres connection. */
export const DEMO_CONNECTION: Connection = {
  id: "00000000-0000-4000-8000-0000000000c1",
  userId: LOREN_ID,
  name: "Demo Warehouse",
  environment: "demo",
  address: "postgresql://admin:secret@127.0.0.1:5432/demo-warehouse",
};

/** Loren's connection to a warehouse type the service doesn't support. */
export const UNSUPPORTED_CONNECTION: Connection = {
  id: "00000000-0000-4000-8000-0000000000c2",
  userId: LOREN_ID,
  name: "Snowflake",
  environment: "production",
  address: "snowflake://account/analytics",
};

/** What the fake gateway describes. */
export const FIXTURE_SCHEMAS: Schema[] = [
  {
    name: "movie",
    tables: [
      {
        name: "movies",
        kind: "table",
        columns: [
          { name: "movie_id", type: "integer", nullable: false, primaryKey: true },
          { name: "title", type: "text", nullable: true, primaryKey: false },
        ],
      },
    ],
  },
];

/** Rows the fake gateway returns for `movie.movies`. */
export const FIXTURE_ROWS: SampleRows = {
  columns: ["movie_id", "title"],
  rows: [
    { movie_id: 1, title: "Toy Story (1995)" },
    { movie_id: 2, title: "Jumanji (1995)" },
  ],
};

/** A UsersClient backed by a map, with switches for failures. */
export interface FakeUsersClient extends UsersClient {
  /** Connections per user id. A user missing from the map does not exist. */
  connectionsByUser: Map<string, Connection[]>;
  /** When false, ping reports down and every lookup throws `502`. */
  up: boolean;
}

/** Creates a fake users client holding Loren's two connections and an empty user. */
export function createFakeUsersClient(): FakeUsersClient {
  const fake: FakeUsersClient = {
    connectionsByUser: new Map([
      [LOREN_ID, [DEMO_CONNECTION, UNSUPPORTED_CONNECTION]],
      [EMPTY_USER_ID, []],
    ]),
    up: true,

    ping() {
      return Promise.resolve(fake.up);
    },

    listConnections(userId) {
      if (!fake.up) return Promise.reject(downError());
      const list = fake.connectionsByUser.get(userId);
      return Promise.resolve(list ? list.map((connection) => ({ ...connection })) : null);
    },

    getConnection(connectionId) {
      if (!fake.up) return Promise.reject(downError());
      const match = [...fake.connectionsByUser.values()].flat().find((connection) => connection.id === connectionId);
      return Promise.resolve(match ? { ...match } : null);
    },
  };
  return fake;
}

/** The error the real client throws when the users service is down. */
function downError(): HttpError {
  return new HttpError(502, "users_service_unavailable", "Users service unavailable: no response");
}

/** One recorded gateway call. */
export interface GatewayCall {
  method: "describe" | "sample";
  address: string;
  ref?: TableRef;
  limit?: number;
}

/** A WarehouseGateway serving fixtures, recording calls. */
export interface FakeWarehouseGateway extends WarehouseGateway {
  calls: GatewayCall[];
  /** When set, every describe/sample call rejects with this. */
  failure: Error | null;
  closed: boolean;
}

/** Creates a fake gateway that knows `movie.movies`. */
export function createFakeGateway(): FakeWarehouseGateway {
  const fake: FakeWarehouseGateway = {
    calls: [],
    failure: null,
    closed: false,

    describe(address) {
      fake.calls.push({ method: "describe", address });
      if (fake.failure) return Promise.reject(fake.failure);
      return Promise.resolve(structuredClone(FIXTURE_SCHEMAS));
    },

    sample(address, ref, limit) {
      fake.calls.push({ method: "sample", address, ref, limit });
      if (fake.failure) return Promise.reject(fake.failure);
      if (ref.schema !== "movie" || ref.table !== "movies") return Promise.resolve(null);
      return Promise.resolve({ columns: [...FIXTURE_ROWS.columns], rows: FIXTURE_ROWS.rows.slice(0, limit) });
    },

    close() {
      fake.closed = true;
      return Promise.resolve();
    },
  };
  return fake;
}

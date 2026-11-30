/**
 * In-memory UsersRepository for unit tests. Behaves like the Postgres
 * repository (case-insensitive email, preference defaults, cascade-free
 * connection storage) without a database.
 */
import { notFound } from "../../src/http.ts";
import type { UsersRepository } from "../../src/storage/repository.ts";
import type { Connection, Preferences, StoredAgentSettings, User } from "../../src/types.ts";

/** Seeded user matching the database seed. */
export const LOREN: User = {
  userId: "00000000-0000-4000-8000-000000000001",
  firstName: "Loren",
  lastName: "Brown",
  email: "loren.brown@data-wizard.demo",
};

/** Seeded user with no preferences row and no connections. */
export const SAM: User = {
  userId: "00000000-0000-4000-8000-000000000002",
  firstName: "Sam",
  lastName: "Plus",
  email: "sam+test@data-wizard.demo",
};

/** Seeded connection owned by LOREN. */
export const DEMO_CONNECTION: Connection = {
  id: "00000000-0000-4000-8000-0000000000c1",
  userId: LOREN.userId,
  name: "Demo Warehouse",
  environment: "demo",
  address: "postgresql://admin@127.0.0.1:5432/demo-warehouse",
};

/** In-memory repository plus a switch to simulate a database outage. */
export interface InMemoryRepository extends UsersRepository {
  /** When `true`, `ping` reports the database as down. */
  databaseDown: boolean;
}

/**
 * Creates a repository seeded with LOREN (with preferences and one
 * connection) and SAM (with neither).
 */
export function createInMemoryRepository(): InMemoryRepository {
  const users = new Map<string, User>([LOREN, SAM].map((user) => [user.userId, { ...user }]));
  const preferences = new Map<string, Preferences>([
    [LOREN.userId, { userId: LOREN.userId, darkMode: true, devMode: false }],
  ]);
  const connections = new Map<string, Connection>([[DEMO_CONNECTION.id, { ...DEMO_CONNECTION }]]);
  const agentSettings = new Map<string, StoredAgentSettings>();
  let nextId = 1;

  /** Generates a deterministic UUID-shaped id for new connections. */
  const newId = (): string => `10000000-0000-4000-8000-${String(nextId++).padStart(12, "0")}`;

  const repository: InMemoryRepository = {
    databaseDown: false,

    ping() {
      return Promise.resolve(!repository.databaseDown);
    },

    findUserByEmail(email) {
      const wanted = email.trim().toLowerCase();
      const user = [...users.values()].find((candidate) => candidate.email.toLowerCase() === wanted);
      return Promise.resolve(user ? { ...user } : null);
    },

    userExists(userId) {
      return Promise.resolve(users.has(userId));
    },

    getPreferences(userId) {
      const stored = preferences.get(userId);
      return Promise.resolve(stored ? { ...stored } : null);
    },

    upsertPreferences(userId, update) {
      const current = preferences.get(userId) ?? { userId, darkMode: false, devMode: false };
      const next = { ...current, ...update };
      preferences.set(userId, next);
      return Promise.resolve({ ...next });
    },

    listConnections(userId) {
      const owned = [...connections.values()]
        .filter((connection) => connection.userId === userId)
        .sort((a, b) => a.name.localeCompare(b.name));
      return Promise.resolve(owned.map((connection) => ({ ...connection })));
    },

    getConnection(id) {
      const connection = connections.get(id);
      return Promise.resolve(connection ? { ...connection } : null);
    },

    createConnection(input) {
      const connection = { ...input, id: newId() };
      connections.set(connection.id, connection);
      return Promise.resolve({ ...connection });
    },

    updateConnection(id, fields) {
      const current = connections.get(id);
      if (!current) return Promise.resolve(null);
      const next = { ...current, ...fields };
      connections.set(id, next);
      return Promise.resolve({ ...next });
    },

    deleteConnection(id) {
      return Promise.resolve(connections.delete(id));
    },

    getAgentSettings(userId) {
      const stored = agentSettings.get(userId);
      return Promise.resolve(stored ? { ...stored } : null);
    },

    saveAgentSettings(userId, write) {
      if (!users.has(userId)) return Promise.reject(notFound("User"));
      const current = agentSettings.get(userId);
      const next: StoredAgentSettings = {
        userId,
        model: write.model,
        apiKey: write.apiKey ? write.apiKey.secret : (current?.apiKey ?? null),
        apiKeyHint: write.apiKey ? write.apiKey.hint : (current?.apiKeyHint ?? null),
        updatedAt: new Date().toISOString(),
      };
      agentSettings.set(userId, next);
      return Promise.resolve({ ...next });
    },

    clearAgentApiKey(userId) {
      const current = agentSettings.get(userId);
      if (current) agentSettings.set(userId, { ...current, apiKey: null, apiKeyHint: null });
      return Promise.resolve();
    },
  };
  return repository;
}

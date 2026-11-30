/**
 * In-memory UserClient, used by tests and when PUBLIC_USE_MOCK_SERVICES=true.
 * It behaves like the users service (case-insensitive email, preference
 * defaults, connection CRUD) without a network.
 *
 * Each client instance owns its own copy of the seed data, so tests and page
 * reloads start from a clean state.
 */
import { DEFAULT_USER_EMAIL } from "./default-user.ts";
import type {
  AgentSettings,
  Connection,
  Preferences,
  User,
  UserClient,
  UserPreferences,
} from "./types.ts";

/** A seed user with their starting preferences. */
export interface SeedUser extends User {
  preferences: UserPreferences;
}

/** The database's default user (same UUID as the `data-wizard` seed). */
export const LOREN_SEED: SeedUser = {
  userId: "00000000-0000-4000-8000-000000000001",
  firstName: "Loren",
  lastName: "Brown",
  email: DEFAULT_USER_EMAIL,
  preferences: { darkMode: true, devMode: false },
};

/** Mock-only user with dev mode off. */
export const ANALYST_SEED: SeedUser = {
  userId: "00000000-0000-4000-8000-0000000000a1",
  firstName: "Avery",
  lastName: "Analyst",
  email: "analyst@data-wizard.demo",
  preferences: { darkMode: false, devMode: false },
};

/** Mock-only user with dev mode on. */
export const ENGINEER_SEED: SeedUser = {
  userId: "00000000-0000-4000-8000-0000000000e1",
  firstName: "Emery",
  lastName: "Engineer",
  email: "engineer@data-wizard.demo",
  preferences: { darkMode: false, devMode: true },
};

/** All seed users. */
export const SEED_USERS: readonly SeedUser[] = [LOREN_SEED, ANALYST_SEED, ENGINEER_SEED];

/** Loren's seeded connection to the local demo warehouse. */
export const DEMO_CONNECTION_SEED: Connection = {
  id: "00000000-0000-4000-8000-0000000000c1",
  userId: LOREN_SEED.userId,
  name: "Demo Warehouse",
  environment: "demo",
  address: "postgresql://admin@127.0.0.1:5432/demo-warehouse",
};

/**
 * Strips the preferences from a seed user.
 * @param seed - Seed user.
 */
function toUser({ userId, firstName, lastName, email }: SeedUser): User {
  return { userId, firstName, lastName, email };
}

/**
 * Creates a mock UserClient.
 * @param seed - Users to start with. Defaults to {@link SEED_USERS}.
 * @returns A fresh client with isolated state.
 */
export function createMockUserClient(seed: readonly SeedUser[] = SEED_USERS): UserClient {
  const users = new Map<string, User>(seed.map((user) => [user.userId, toUser(user)]));
  const preferences = new Map<string, Preferences>(
    seed.map((user) => [user.userId, { userId: user.userId, ...user.preferences }]),
  );
  const connections = new Map<string, Connection>(
    seed.some((user) => user.userId === LOREN_SEED.userId)
      ? [[DEMO_CONNECTION_SEED.id, { ...DEMO_CONNECTION_SEED }]]
      : [],
  );

  // The mock keeps the key in memory like the service keeps it encrypted:
  // it is never returned, only its hint.
  const agentSettings = new Map<string, { model: string; apiKey: string | null; updatedAt: string }>();

  /**
   * Builds the public view of a user's agent settings.
   * @param userId - User UUID.
   */
  const publicAgentSettings = (userId: string): AgentSettings => {
    const stored = agentSettings.get(userId);
    const apiKey = stored?.apiKey ?? null;
    return {
      userId,
      model: stored?.model ?? null,
      hasApiKey: apiKey !== null,
      // Same rule as the service: keys shorter than 12 characters get no hint.
      apiKeyHint: apiKey !== null && apiKey.length >= 12 ? apiKey.slice(-4) : null,
      updatedAt: stored?.updatedAt ?? null,
    };
  };

  /**
   * Returns the user id or rejects when the user is unknown.
   * @param userId - User UUID.
   */
  const requireUser = (userId: string): string => {
    if (!users.has(userId)) throw new Error(`Unknown user id: ${userId}`);
    return userId;
  };

  // `Promise.resolve().then(...)` turns a thrown error into a rejection.
  return {
    checkHealth() {
      return Promise.resolve({ status: "ok", database: "ok" });
    },

    findByEmail(email) {
      const wanted = email.trim().toLowerCase();
      const match = [...users.values()].find((user) => user.email.toLowerCase() === wanted);
      return Promise.resolve(match ? { ...match } : null);
    },

    getPreferences(userId) {
      return Promise.resolve().then(() => {
        requireUser(userId);
        return { ...(preferences.get(userId) ?? { userId, darkMode: false, devMode: false }) };
      });
    },

    updatePreferences(userId, update) {
      return Promise.resolve().then(() => {
        requireUser(userId);
        const current = preferences.get(userId) ?? { userId, darkMode: false, devMode: false };
        const next = { ...current, ...update };
        preferences.set(userId, next);
        return { ...next };
      });
    },

    listConnections(userId) {
      return Promise.resolve().then(() => {
        requireUser(userId);
        return [...connections.values()]
          .filter((connection) => connection.userId === userId)
          .sort((a, b) => a.name.localeCompare(b.name))
          .map((connection) => ({ ...connection }));
      });
    },

    getConnection(id) {
      const connection = connections.get(id);
      return Promise.resolve(connection ? { ...connection } : null);
    },

    createConnection(input) {
      return Promise.resolve().then(() => {
        requireUser(input.userId);
        const connection = { ...input, id: crypto.randomUUID() };
        connections.set(connection.id, connection);
        return { ...connection };
      });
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
      return Promise.resolve().then(() => publicAgentSettings(requireUser(userId)));
    },

    saveAgentSettings(userId, update) {
      return Promise.resolve().then(() => {
        requireUser(userId);
        const newKey = update.apiKey?.trim() ?? "";
        const savedKey = agentSettings.get(userId)?.apiKey ?? null;
        if (newKey === "" && savedKey === null) throw new Error("apiKey is required when no key is saved");
        agentSettings.set(userId, {
          model: update.model.trim(),
          apiKey: newKey === "" ? savedKey : newKey,
          updatedAt: new Date().toISOString(),
        });
        return publicAgentSettings(userId);
      });
    },

    removeAgentApiKey(userId) {
      return Promise.resolve().then(() => {
        requireUser(userId);
        const stored = agentSettings.get(userId);
        if (stored) agentSettings.set(userId, { ...stored, apiKey: null });
      });
    },
  };
}

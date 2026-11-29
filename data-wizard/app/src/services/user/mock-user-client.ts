/**
 * In-memory UserClient used until the User Service exists.
 *
 * Each client instance owns its own copy of the seed data, so tests and page
 * reloads start from a clean state. API keys are held in memory only and are
 * never written to browser storage.
 */
import type { User, UserClient, UserPreferences } from "./types.ts";

/** Seed user with dev mode off. */
export const ANALYST_SEED: User = {
  id: "u-analyst",
  email: "analyst@datawizard.dev",
  displayName: "Avery Analyst",
  preferences: { darkMode: false, devMode: false },
};

/** Seed user with dev mode on. */
export const ENGINEER_SEED: User = {
  id: "u-engineer",
  email: "engineer@datawizard.dev",
  displayName: "Emery Engineer",
  preferences: { darkMode: false, devMode: true },
};

/** Seed user with dark and dev mode on. */
export const ADMIN_SEED: User = {
  id: "u-admin",
  email: "admin@datawizard.dev",
  displayName: "Addison Admin",
  preferences: { darkMode: true, devMode: true },
};

/** Seed users. The same ids should be reused by the future `users` DB seed. */
export const SEED_USERS: readonly User[] = [ANALYST_SEED, ENGINEER_SEED, ADMIN_SEED];

/** Mock client with a test-only accessor for the stored key. */
export interface MockUserClient extends UserClient {
  /**
   * Returns the API key saved for a user, for test assertions.
   * @param id - User id.
   */
  getStoredApiKey(id: string): string | undefined;
}

/**
 * Normalizes an email for lookups.
 * @param email - Raw email text.
 */
function normalizeEmail(email: string): string {
  return email.trim().toLowerCase();
}

/**
 * Deep-copies a user so callers can't mutate the client's internal state.
 * @param user - User to copy.
 */
function copyUser(user: User): User {
  return { ...user, preferences: { ...user.preferences } };
}

/**
 * Creates a mock UserClient seeded with {@link SEED_USERS}.
 * @param seed - Users to start with. Defaults to {@link SEED_USERS}.
 * @returns A fresh client with isolated state.
 */
export function createMockUserClient(seed: readonly User[] = SEED_USERS): MockUserClient {
  const users = new Map<string, User>(seed.map((user) => [user.id, copyUser(user)]));
  const apiKeys = new Map<string, string>();

  /**
   * Returns the stored user or throws when the id is unknown.
   * @param id - User id.
   */
  function requireUser(id: string): User {
    const user = users.get(id);
    if (!user) throw new Error(`Unknown user id: ${id}`);
    return user;
  }

  return {
    findByEmail(email) {
      const wanted = normalizeEmail(email);
      const match = [...users.values()].find((user) => normalizeEmail(user.email) === wanted);
      return Promise.resolve(match ? copyUser(match) : null);
    },

    getUser(id) {
      const user = users.get(id);
      return Promise.resolve(user ? copyUser(user) : null);
    },

    // `Promise.resolve().then` turns a thrown error into a rejection.
    updatePreferences(id, preferences: Partial<UserPreferences>) {
      return Promise.resolve().then(() => {
        const user = requireUser(id);
        user.preferences = { ...user.preferences, ...preferences };
        return copyUser(user);
      });
    },

    saveApiKey(id, apiKey) {
      return Promise.resolve().then(() => {
        requireUser(id);
        apiKeys.set(id, apiKey);
      });
    },

    getStoredApiKey(id) {
      return apiKeys.get(id);
    },
  };
}

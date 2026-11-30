/**
 * Shared types for the users service integration. They mirror the service's
 * API (`data-wizard/services/users/openapi.yaml`).
 *
 * The UI only depends on the `UserClient` interface, so the in-memory mock and
 * the HTTP client are interchangeable.
 */

/** Allowed warehouse connection environments. */
export const ENVIRONMENTS = ["demo", "developer", "test", "production"] as const;

/** A warehouse connection environment. */
export type Environment = (typeof ENVIRONMENTS)[number];

/** A user, as returned by `GET /users/user/{email}`. */
export interface User {
  /** The user's UUID; every other call takes it. */
  userId: string;
  firstName: string;
  lastName: string;
  email: string;
}

/** UI preference values. */
export interface UserPreferences {
  /** Render the app with Ant Design's dark algorithm. */
  darkMode: boolean;
  /** Show developer-only views such as Status. */
  devMode: boolean;
}

/** A user's stored preferences. */
export interface Preferences extends UserPreferences {
  userId: string;
}

/** Editable fields of a warehouse connection. */
export interface ConnectionFields {
  name: string;
  environment: Environment;
  address: string;
}

/** Input for creating a connection. */
export interface ConnectionCreate extends ConnectionFields {
  userId: string;
}

/** A stored warehouse connection. */
export interface Connection extends ConnectionCreate {
  id: string;
}

/** Result of the users service health check. Never thrown: an unreachable service is `unavailable`. */
export interface UserServiceHealth {
  status: "ok" | "unavailable";
  /** `unknown` when the service itself could not be reached. */
  database: "ok" | "unreachable" | "unknown";
}

/** Contract every users service client implementation must satisfy. */
export interface UserClient {
  /** Checks the service and its database. Never rejects. */
  checkHealth(): Promise<UserServiceHealth>;

  /**
   * Looks up a user by email. Matching ignores case and surrounding whitespace.
   * @returns The user (including `userId`), or `null` when none exists.
   */
  findByEmail(email: string): Promise<User | null>;

  /**
   * Returns a user's preferences (defaults if none are stored).
   * @throws When the user does not exist.
   */
  getPreferences(userId: string): Promise<Preferences>;

  /**
   * Saves a partial preference update.
   * @returns The full, updated preferences.
   * @throws When the user does not exist.
   */
  updatePreferences(userId: string, update: Partial<UserPreferences>): Promise<Preferences>;

  /** Lists a user's warehouse connections. @throws When the user does not exist. */
  listConnections(userId: string): Promise<Connection[]>;

  /** Returns one connection, or `null` when it does not exist. */
  getConnection(id: string): Promise<Connection | null>;

  /** Creates a connection. @throws When the user does not exist or a field is invalid. */
  createConnection(input: ConnectionCreate): Promise<Connection>;

  /** Replaces a connection's fields. @returns The connection, or `null` when it does not exist. */
  updateConnection(id: string, fields: ConnectionFields): Promise<Connection | null>;

  /** Deletes a connection. @returns `true` if deleted, `false` if it did not exist. */
  deleteConnection(id: string): Promise<boolean>;
}

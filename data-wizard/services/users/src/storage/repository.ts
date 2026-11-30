/**
 * Data access contract for the users service. Handlers depend only on this
 * interface; `postgres-repository.ts` implements it against Postgres, and the
 * unit tests use an in-memory version.
 */
import type {
  AgentSettingsWrite,
  Connection,
  ConnectionCreate,
  ConnectionFields,
  Preferences,
  PreferencesUpdate,
  StoredAgentSettings,
  User,
} from "../types.ts";

/** Storage operations used by the HTTP handlers. */
export interface UsersRepository {
  /** Returns `true` when the database answers a trivial query. Never throws. */
  ping(): Promise<boolean>;

  /**
   * Finds a user by email, ignoring case and surrounding whitespace.
   * @param email - Email to look up.
   * @returns The user, or `null` when none matches.
   */
  findUserByEmail(email: string): Promise<User | null>;

  /**
   * Checks whether a user exists.
   * @param userId - User UUID.
   */
  userExists(userId: string): Promise<boolean>;

  /**
   * Returns a user's stored preferences.
   * @param userId - User UUID.
   * @returns The preferences, or `null` when the user has no stored row.
   */
  getPreferences(userId: string): Promise<Preferences | null>;

  /**
   * Merges a partial update into a user's preferences, creating the row
   * (with `false` defaults) if missing. The user must exist.
   * @param userId - User UUID.
   * @param update - Fields to change.
   * @returns The full, updated preferences.
   */
  upsertPreferences(userId: string, update: PreferencesUpdate): Promise<Preferences>;

  /**
   * Lists a user's connections, oldest name first.
   * @param userId - User UUID.
   */
  listConnections(userId: string): Promise<Connection[]>;

  /**
   * Returns one connection.
   * @param id - Connection UUID.
   * @returns The connection, or `null` when it does not exist.
   */
  getConnection(id: string): Promise<Connection | null>;

  /**
   * Creates a connection. The user must exist.
   * @param input - User and connection fields.
   * @returns The created connection with its new id.
   */
  createConnection(input: ConnectionCreate): Promise<Connection>;

  /**
   * Replaces a connection's editable fields.
   * @param id - Connection UUID.
   * @param fields - New field values.
   * @returns The updated connection, or `null` when it does not exist.
   */
  updateConnection(id: string, fields: ConnectionFields): Promise<Connection | null>;

  /**
   * Deletes a connection.
   * @param id - Connection UUID.
   * @returns `true` if a connection was deleted, `false` if none existed.
   */
  deleteConnection(id: string): Promise<boolean>;

  /**
   * Returns a user's stored agent settings.
   * @param userId - User UUID.
   * @returns The settings (key still encrypted), or `null` when none are saved.
   */
  getAgentSettings(userId: string): Promise<StoredAgentSettings | null>;

  /**
   * Creates or updates a user's agent settings. When `apiKey` is left out the
   * stored key is kept. The user must exist.
   * @param userId - User UUID.
   * @param write - Model and, optionally, the new encrypted key and its hint.
   * @returns The stored settings.
   * @throws {HttpError} `404` when the user does not exist.
   */
  saveAgentSettings(userId: string, write: AgentSettingsWrite): Promise<StoredAgentSettings>;

  /**
   * Removes a user's saved key, keeping the model. Does nothing when no
   * settings are saved.
   * @param userId - User UUID.
   */
  clearAgentApiKey(userId: string): Promise<void>;
}

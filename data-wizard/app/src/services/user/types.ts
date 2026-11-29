/**
 * Shared types for the User Service integration.
 *
 * The UI only depends on the `UserClient` interface, so the in-memory mock and
 * the future HTTP client are interchangeable.
 */

/** UI preferences stored per user. */
export interface UserPreferences {
  /** Render the app with Ant Design's dark algorithm. */
  darkMode: boolean;
  /** Show developer-only views such as Status. */
  devMode: boolean;
}

/** A user as returned by the User Service. */
export interface User {
  id: string;
  email: string;
  displayName: string;
  preferences: UserPreferences;
}

/** Contract every User Service client implementation must satisfy. */
export interface UserClient {
  /**
   * Looks up a user by email. Matching ignores case and surrounding whitespace.
   * @param email - Email address entered by the user.
   * @returns The matching user, or `null` when none exists.
   */
  findByEmail(email: string): Promise<User | null>;

  /**
   * Fetches a user by id.
   * @param id - User id.
   * @returns The user, or `null` when the id is unknown.
   */
  getUser(id: string): Promise<User | null>;

  /**
   * Saves a partial set of UI preferences.
   * @param id - User id.
   * @param preferences - Preference fields to change.
   * @returns The updated user.
   * @throws When the user does not exist.
   */
  updatePreferences(id: string, preferences: Partial<UserPreferences>): Promise<User>;

  /**
   * Saves the user's private API key for the agent integration.
   * @param id - User id.
   * @param apiKey - Raw key text as pasted by the user.
   * @throws When the user does not exist.
   */
  saveApiKey(id: string, apiKey: string): Promise<void>;
}

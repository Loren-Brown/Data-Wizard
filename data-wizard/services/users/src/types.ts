/**
 * API data types (camelCase, as sent over HTTP). See `openapi.yaml`.
 */

/** Allowed warehouse connection environments (matches the database CHECK). */
export const ENVIRONMENTS = ["demo", "developer", "test", "production"] as const;

/** A warehouse connection environment. */
export type Environment = (typeof ENVIRONMENTS)[number];

/** A user, as returned by `GET /users/user/{email}`. */
export interface User {
  /** The user's UUID; every other endpoint takes it as `{userId}`. */
  userId: string;
  firstName: string;
  lastName: string;
  email: string;
}

/** A user's UI preferences. */
export interface Preferences {
  userId: string;
  darkMode: boolean;
  devMode: boolean;
}

/** Fields accepted by `POST /users/app-preferences/{userId}`; at least one. */
export interface PreferencesUpdate {
  darkMode?: boolean;
  devMode?: boolean;
}

/** Editable fields of a warehouse connection (`PUT` body). */
export interface ConnectionFields {
  name: string;
  environment: Environment;
  address: string;
}

/** Body of `POST /users/connection`. */
export interface ConnectionCreate extends ConnectionFields {
  userId: string;
}

/** A stored warehouse connection. */
export interface Connection extends ConnectionCreate {
  id: string;
}

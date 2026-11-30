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

/** An encrypted secret: AES-256-GCM ciphertext (with its tag) and the IV. */
export interface EncryptedSecret {
  ciphertext: Uint8Array;
  iv: Uint8Array;
}

/**
 * A user's agent settings as returned to the app. The API key itself is
 * never included: only whether one is saved and its last 4 characters.
 */
export interface AgentSettings {
  userId: string;
  /** Model ID, or `null` when nothing is saved. */
  model: string | null;
  hasApiKey: boolean;
  /** Last 4 characters of the saved key, or `null` (no key, or a short key). */
  apiKeyHint: string | null;
  /** ISO timestamp of the last save, or `null` when nothing is saved. */
  updatedAt: string | null;
}

/** Body of `PUT /users/agent-settings/{userId}`. */
export interface AgentSettingsUpdate {
  model: string;
  /** New key; when left out the saved key is kept. */
  apiKey?: string;
}

/** Body of `GET /users/agent-settings/{userId}/secret` (agent service only). */
export interface AgentSecret {
  userId: string;
  model: string;
  apiKey: string;
}

/** Agent settings as stored: the key is encrypted. */
export interface StoredAgentSettings {
  userId: string;
  model: string;
  apiKey: EncryptedSecret | null;
  apiKeyHint: string | null;
  /** ISO timestamp. */
  updatedAt: string;
}

/** What the repository saves; `apiKey` left out keeps the stored key. */
export interface AgentSettingsWrite {
  model: string;
  apiKey?: { secret: EncryptedSecret; hint: string | null };
}

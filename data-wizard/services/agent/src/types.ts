/**
 * Data types shared across the agent service. API bodies are camelCase, as
 * sent over HTTP; see `openapi.yaml`.
 */

/** Warehouse connection environments (matches the users service). */
export const ENVIRONMENTS = ["demo", "developer", "test", "production"] as const;

/** A warehouse connection environment. */
export type Environment = (typeof ENVIRONMENTS)[number];

/** A warehouse connection, as returned by the users service. */
export interface Connection {
  id: string;
  userId: string;
  name: string;
  environment: Environment;
  /** Postgres URI. May hold credentials: never returned or logged by this service. */
  address: string;
}

/** A user's model and decrypted OpenRouter key, from the users service's internal `/secret` endpoint. */
export interface AgentSecret {
  model: string;
  apiKey: string;
}

/** A warehouse column (from the warehouse service's description). */
export interface Column {
  name: string;
  type: string;
  nullable: boolean;
  primaryKey: boolean;
}

/** A warehouse table or view. */
export interface Table {
  name: string;
  kind: "table" | "view";
  columns: Column[];
}

/** A warehouse schema and its tables. */
export interface Schema {
  name: string;
  tables: Table[];
}

/** Body of the warehouse service's `GET /warehouse/description/{warehouseConnectionId}`. */
export interface WarehouseDescription {
  warehouseConnectionId: string;
  name: string;
  schemas: Schema[];
}

/** One entry of a session's chat history, as returned by `GET …/messages`. */
export type ChatMessage =
  | { role: "user" | "assistant"; text: string }
  | { role: "tool"; callId: string; name: string; arguments: string; output: string };

/** Agent personas a session can use. */
export const PERSONAS = ["gandolf", "inspector", "transformer"] as const;

/**
 * `gandolf`: the snarky chat wizard (default). `inspector`: neutral, JSON-only,
 * checks data for the data quality service. `transformer`: neutral, JSON-only,
 * writes SELECT transforms for the transform service.
 */
export type Persona = (typeof PERSONAS)[number];

/**
 * A caller-supplied JSON schema for the Inspector's final reply (structured
 * output). Sent to the model provider as a strict `json_schema` response format.
 */
export interface OutputSchema {
  /** Schema name (letters, digits, `_`, `-`; at most 64). */
  name: string;
  /** JSON Schema object for the reply. */
  schema: Record<string, unknown>;
}

/** Body of `POST /agent/session` (201). */
export interface SessionInfo {
  sessionId: string;
  warehouseConnectionId: string;
  persona: Persona;
  model: string;
  /** ISO timestamp. */
  createdAt: string;
}

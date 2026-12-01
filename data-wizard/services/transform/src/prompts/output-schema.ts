/**
 * Builds the structured-output schema sent with each transformer session. The
 * agent service hands it to the model provider as a strict `json_schema`
 * response format, so the reply's shape is enforced. What the schema can't
 * express (names, the target table, compiling) is checked by
 * `changes/parse-reply.ts` and the compiler.
 */

/** Schema name sent to the agent service. */
export const OUTPUT_SCHEMA_NAME = "transform_reply";

/** The `outputSchema` field of `POST /agent/session`. */
export interface OutputSchema {
  name: string;
  schema: Record<string, unknown>;
}

/**
 * Builds a strict object schema (every property required, no extras).
 * @param properties - Property schemas.
 */
function strictObject(properties: Record<string, unknown>): Record<string, unknown> {
  return { type: "object", properties, required: Object.keys(properties), additionalProperties: false };
}

/** Builds the reply schema: a summary and the virtual tables. */
export function buildOutputSchema(): OutputSchema {
  const table = strictObject({
    schema: { type: "string" },
    name: { type: "string" },
    mode: { type: "string", enum: ["replace", "new"] },
    sql: { type: "string" },
    primaryKey: { type: "array", items: { type: "string" } },
  });
  return {
    name: OUTPUT_SCHEMA_NAME,
    schema: strictObject({ summary: { type: "string" }, tables: { type: "array", items: table } }),
  };
}

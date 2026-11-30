/**
 * Builds the structured-output schema sent with each Inspector session. The
 * agent service hands it to the model provider as a strict `json_schema`
 * response format, so the reply's shape is enforced: column names and issue
 * ids are enums, and attributes are `{name, value}` string pairs (strict mode
 * allows no free-form objects; values are JSON text, decoded by `parse-reply.ts`).
 * "Every column exactly once" can't be expressed here; `parse-reply.ts` checks it.
 */
import { CATALOG } from "./catalog.ts";

/** Schema name sent to the agent service. */
export const OUTPUT_SCHEMA_NAME = "data_quality_reply";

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

/**
 * Builds the reply schema for one batch.
 * @param columns - The batch's column names.
 */
export function buildOutputSchema(columns: readonly string[]): OutputSchema {
  const columnName = { type: "string", enum: [...columns] };
  const attribute = strictObject({ name: { type: "string" }, value: { type: "string" } });
  const issue = strictObject({
    issueId: { type: "string", enum: CATALOG.map((entry) => entry.issueId) },
    attributes: { type: "array", items: attribute },
  });
  return {
    name: OUTPUT_SCHEMA_NAME,
    schema: strictObject({
      columns: { type: "array", items: strictObject({ column: columnName, issues: { type: "array", items: issue } }) },
      clean: { type: "array", items: columnName },
    }),
  };
}

/** GET /transform/virtual/{warehouseConnectionId}: the current virtual tables, for the warehouse service. */
import { toVirtualTables } from "../changes/present.ts";
import { parseIncludeDraft, requireUuidParam } from "../validation.ts";
import type { Handler } from "./types.ts";

/**
 * Returns the current virtual tables (applied, plus the draft unless
 * `?draft=false`), each with SQL compiled from the current templates.
 */
export const getVirtual: Handler = async ({ params, url, repository, macros, logWarning }) => {
  const connectionId = requireUuidParam(params.warehouseConnectionId, "warehouseConnectionId");
  const includeDraft = parseIncludeDraft(url.searchParams.get("draft"));
  const versions = await repository.currentVersions(connectionId, includeDraft);
  const tables = toVirtualTables(versions, macros, (error) => {
    logWarning(`Skipping a virtual table that no longer compiles: ${error.message}`);
  });
  return { status: 200, body: { tables } };
};

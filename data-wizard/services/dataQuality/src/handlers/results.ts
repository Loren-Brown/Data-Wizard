/** GET /data-quality/results/{warehouseConnectionId}. */
import { parseResultsQuery, requireUuidParam } from "../validation.ts";
import type { Handler } from "./types.ts";

/** Returns stored quality results for a connection (optionally one schema or table). */
export const getResults: Handler = async ({ params, url, repository }) => {
  const connectionId = requireUuidParam(params.warehouseConnectionId, "warehouseConnectionId");
  const query = parseResultsQuery(url.searchParams);
  return { status: 200, body: { columns: await repository.listResults(connectionId, query) } };
};

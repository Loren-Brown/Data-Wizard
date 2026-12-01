/** POST /warehouse/virtual/check: used by the transform service before it saves a draft. */
import { readJson } from "../http.ts";
import { parseCheckRequest } from "../validation.ts";
import { loadPostgresConnection } from "./connection.ts";
import type { Handler } from "./types.ts";

/**
 * Checks virtual table queries against the real warehouse without writing:
 * column names and types, or the Postgres error, for each query.
 */
export const checkVirtualQueries: Handler = async ({ request, users, warehouses }) => {
  const checkRequest = parseCheckRequest(await readJson(request));
  const connection = await loadPostgresConnection(users, checkRequest.warehouseConnectionId);
  const results = await warehouses.check(connection.address, checkRequest.queries, checkRequest.trialRows);
  return { status: 200, body: { results } };
};

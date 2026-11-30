/** POST /warehouse/data. */
import { notFound, readJson } from "../http.ts";
import type { DataSample } from "../types.ts";
import { parseSampleRequest } from "../validation.ts";
import { loadPostgresConnection } from "./connection.ts";
import type { Handler } from "./types.ts";

/** Returns up to `sampleLimit` rows from one table or view. */
export const sampleData: Handler = async ({ request, users, warehouses }) => {
  const sampleRequest = parseSampleRequest(await readJson(request));
  const connection = await loadPostgresConnection(users, sampleRequest.warehouseConnectionId);
  const sample = await warehouses.sample(
    connection.address,
    { schema: sampleRequest.schema, table: sampleRequest.table },
    sampleRequest.sampleLimit,
  );
  if (sample === null) throw notFound("Table");
  const body: DataSample = { ...sampleRequest, ...sample };
  return { status: 200, body };
};

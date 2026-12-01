/** POST /warehouse/data. */
import { notFound, readJson } from "../http.ts";
import type { DataSample } from "../types.ts";
import { parseSampleRequest } from "../validation.ts";
import { loadPostgresConnection } from "./connection.ts";
import type { Handler } from "./types.ts";

/**
 * Returns up to `sampleLimit` rows from one table or view. With
 * `view: "virtual"`, a virtual table runs its compiled SELECT in the
 * read-only wrapper, a replaced original is not found, and any other table
 * reads as usual. In the original view, `<table>_virtual` names are looked up
 * in the catalog like any other name (so they are not found).
 */
export const sampleData: Handler = async ({ request, users, warehouses, transforms }) => {
  const sampleRequest = parseSampleRequest(await readJson(request));
  const connection = await loadPostgresConnection(users, sampleRequest.warehouseConnectionId);
  const { schema, table } = sampleRequest;

  if (sampleRequest.view === "virtual") {
    const virtualTables = await transforms.getVirtual(connection.id);
    const virtualTable = virtualTables.find((entry) => entry.schema === schema && entry.name === table);
    if (virtualTable !== undefined) {
      const rows = await warehouses.query(connection.address, virtualTable.compiledSql, sampleRequest.sampleLimit);
      const body: DataSample = { ...sampleRequest, columns: virtualTable.columns.map((column) => column.name), rows };
      return { status: 200, body };
    }
    // A replaced original is swapped out of the virtual warehouse.
    if (virtualTables.some((entry) => entry.schema === schema && entry.virtualOf === table)) throw notFound("Table");
  }

  const sample = await warehouses.sample(connection.address, { schema, table }, sampleRequest.sampleLimit);
  if (sample === null) throw notFound("Table");
  const body: DataSample = { ...sampleRequest, ...sample };
  return { status: 200, body };
};

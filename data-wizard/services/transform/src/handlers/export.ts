/** GET /transform/export/{warehouseConnectionId}?format=sql|dbt: downloads the applied transforms. */
import { buildDbtFiles, DBT_PROJECT, packDbtProject } from "../export/dbt-export.ts";
import { buildSqlExport } from "../export/sql-export.ts";
import { FileDownload, HttpError } from "../http.ts";
import { parseExportFormat, requireUuidParam } from "../validation.ts";
import type { Handler } from "./types.ts";

/** Exports the applied virtual tables (never the draft) as a SQL script or a dbt project. */
export const exportTransforms: Handler = async ({ params, url, repository, macros, now }) => {
  const connectionId = requireUuidParam(params.warehouseConnectionId, "warehouseConnectionId");
  const format = parseExportFormat(url.searchParams.get("format"));
  const versions = await repository.currentVersions(connectionId, false);
  if (versions.length === 0) throw new HttpError(409, "nothing_to_export", "There are no approved transforms to export");
  const generatedAt = now();
  const stamp = generatedAt.toISOString().slice(0, 10);
  if (format === "sql") {
    return {
      status: 200,
      body: new FileDownload(`data-wizard-transforms-${stamp}.sql`, "application/sql; charset=utf-8", buildSqlExport(versions, macros, generatedAt)),
    };
  }
  const archive = await packDbtProject(buildDbtFiles(versions, macros, generatedAt));
  return { status: 200, body: new FileDownload(`${DBT_PROJECT}-${stamp}.tar.gz`, "application/gzip", archive) };
};

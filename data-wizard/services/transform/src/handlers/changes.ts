/**
 * The change history of a connection:
 *   GET    /transform/changes/{id}            the draft and the applied change sets
 *   POST   /transform/changes/{id}/approve    draft → applied
 *   POST   /transform/changes/{id}/rollback   discard the draft, or undo the latest applied change
 *   DELETE /transform/changes/{id}            reset: disable every change set
 */
import { toChangeSet } from "../changes/present.ts";
import { HttpError } from "../http.ts";
import { requireUuidParam } from "../validation.ts";
import type { Handler } from "./types.ts";

/**
 * Reads the connection id parameter.
 * @param params - Path parameters.
 */
function connectionIdOf(params: Record<string, string>): string {
  return requireUuidParam(params.warehouseConnectionId, "warehouseConnectionId");
}

/** Lists the draft and the applied change sets (newest first). No SQL. */
export const getChanges: Handler = async ({ params, repository }) => {
  const connectionId = connectionIdOf(params);
  const [draft, applied] = await Promise.all([repository.getDraft(connectionId), repository.listApplied(connectionId)]);
  return { status: 200, body: { draft: draft === null ? null : toChangeSet(draft), applied: applied.map(toChangeSet) } };
};

/** Applies the draft. */
export const approve: Handler = async ({ params, repository, now }) => {
  const changeSet = await repository.approveDraft(connectionIdOf(params), now());
  if (changeSet === null) throw new HttpError(409, "no_draft", "There is no draft to approve");
  return { status: 200, body: toChangeSet(changeSet) };
};

/** Discards the draft, or else rolls back the most recently applied change set. */
export const rollback: Handler = async ({ params, repository, now }) => {
  const result = await repository.rollback(connectionIdOf(params), now());
  if (result === null) throw new HttpError(409, "nothing_to_roll_back", "There is nothing to roll back");
  return { status: 200, body: { rolledBack: toChangeSet(result.changeSet) } };
};

/** Reset: marks every change set disabled (kept as history), so Virtual equals Original. */
export const reset: Handler = async ({ params, repository, now }) => {
  await repository.reset(connectionIdOf(params), now());
  return { status: 204 };
};

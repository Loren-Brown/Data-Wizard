/** GET /users/health. */
import type { Handler } from "./types.ts";

/** Reports service and database health: 200 when the database answers, 503 otherwise. */
export const getHealth: Handler = async ({ repository }) => {
  const databaseUp = await repository.ping();
  return databaseUp
    ? { status: 200, body: { status: "ok", database: "ok" } }
    : { status: 503, body: { status: "unavailable", database: "unreachable" } };
};

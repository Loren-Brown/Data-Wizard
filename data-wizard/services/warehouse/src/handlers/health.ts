/** GET /warehouse/health. */
import type { Handler } from "./types.ts";

/**
 * Reports service health: 200 when the users service answers, 503 otherwise.
 * Warehouses are per-user and checked per request, so they're not included.
 */
export const getHealth: Handler = async ({ users }) => {
  return (await users.ping())
    ? { status: 200, body: { status: "ok", usersService: "ok" } }
    : { status: 503, body: { status: "unavailable", usersService: "unreachable" } };
};

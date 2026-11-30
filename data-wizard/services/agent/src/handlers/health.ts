/** GET /agent/health. */
import type { Handler } from "./types.ts";

/**
 * Reports service health: 200 when the users and warehouse services answer,
 * 503 otherwise. The model provider is never called (it needs a user's key).
 */
export const getHealth: Handler = async ({ users, warehouse }) => {
  const [usersUp, warehouseUp] = await Promise.all([users.ping(), warehouse.ping()]);
  const ok = usersUp && warehouseUp;
  return {
    status: ok ? 200 : 503,
    body: {
      status: ok ? "ok" : "unavailable",
      usersService: usersUp ? "ok" : "unreachable",
      warehouseService: warehouseUp ? "ok" : "unreachable",
    },
  };
};

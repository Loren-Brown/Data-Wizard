/** GET /data-quality/health. */
import type { Handler } from "./types.ts";

/** Reports health: 200 when the database and every upstream service answer, 503 otherwise. */
export const getHealth: Handler = async ({ repository, users, warehouse, agent }) => {
  const [database, usersUp, warehouseUp, agentUp] = await Promise.all([
    repository.ping(),
    users.ping(),
    warehouse.ping(),
    agent.ping(),
  ]);
  const ok = database && usersUp && warehouseUp && agentUp;
  /** Converts a ping result to a dependency state. */
  const state = (up: boolean): "ok" | "unreachable" => (up ? "ok" : "unreachable");
  return {
    status: ok ? 200 : 503,
    body: {
      status: ok ? "ok" : "unavailable",
      database: state(database),
      usersService: state(usersUp),
      warehouseService: state(warehouseUp),
      agentService: state(agentUp),
    },
  };
};

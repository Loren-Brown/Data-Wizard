/** GET /transform/health. */
import type { Handler } from "./types.ts";

/** Reports health: 200 when the database and every upstream service answer, 503 otherwise. */
export const getHealth: Handler = async ({ repository, users, warehouse, dataQuality, agent }) => {
  const [database, usersUp, warehouseUp, dataQualityUp, agentUp] = await Promise.all([
    repository.ping(),
    users.ping(),
    warehouse.ping(),
    dataQuality.ping(),
    agent.ping(),
  ]);
  const ok = database && usersUp && warehouseUp && dataQualityUp && agentUp;
  /** Converts a ping result to a dependency state. */
  const state = (up: boolean): "ok" | "unreachable" => (up ? "ok" : "unreachable");
  return {
    status: ok ? 200 : 503,
    body: {
      status: ok ? "ok" : "unavailable",
      database: state(database),
      usersService: state(usersUp),
      warehouseService: state(warehouseUp),
      dataQualityService: state(dataQualityUp),
      agentService: state(agentUp),
    },
  };
};

/** GET /transform/macros: the macro catalog. */
import type { Handler } from "./types.ts";

/** Lists every macro (name, parameters, description). */
export const listMacros: Handler = ({ macros }) =>
  Promise.resolve({
    status: 200,
    body: { macros: [...macros.values()].map(({ name, parameters, description }) => ({ name, parameters, description })) },
  });

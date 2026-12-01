/** POST /transform/fix: asks the agent for a fix and saves it as a draft. */
import { readJson } from "../http.ts";
import { parseFixRequest } from "../validation.ts";
import type { Handler } from "./types.ts";

/** Fixes a table or column; waits for the agent and returns the draft (201). */
export const fix: Handler = async ({ request, fixer }) => {
  const target = parseFixRequest(await readJson(request));
  return { status: 201, body: await fixer.fix(target) };
};

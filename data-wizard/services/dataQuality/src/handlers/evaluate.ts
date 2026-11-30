/** POST /data-quality/evaluate/table and POST /data-quality/evaluate/column. */
import { readJson } from "../http.ts";
import { parseEvaluationTarget } from "../validation.ts";
import type { Handler } from "./types.ts";

/** Checks every column of a table; waits for the result (up to DQ_TIMEOUT_MS). */
export const evaluateTable: Handler = async ({ request, evaluator }) => {
  const target = parseEvaluationTarget(await readJson(request), false);
  return { status: 200, body: await evaluator.evaluate(target) };
};

/** Checks one column; waits for the result (up to DQ_TIMEOUT_MS). */
export const evaluateColumn: Handler = async ({ request, evaluator }) => {
  const target = parseEvaluationTarget(await readJson(request), true);
  return { status: 200, body: await evaluator.evaluate(target) };
};

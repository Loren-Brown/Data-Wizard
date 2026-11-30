/**
 * Splits a check's columns into batches and runs the batches with a
 * concurrency limit. The first failure aborts the rest; every task is waited
 * for (so each closes its agent session) before that failure is thrown.
 */

/**
 * Splits items into consecutive batches.
 * @param items - Items in order.
 * @param size - Most items per batch (at least 1).
 */
export function splitIntoBatches<T>(items: readonly T[], size: number): T[][] {
  const batches: T[][] = [];
  for (let start = 0; start < items.length; start += size) batches.push(items.slice(start, start + size));
  return batches;
}

/**
 * Runs a task per item, at most `concurrency` at once, and returns the
 * results in input order.
 * @param items - Inputs.
 * @param concurrency - Most tasks running at once (at least 1).
 * @param signal - The caller's signal (timeout or shutdown); passed on to every task.
 * @param task - Runs one item; must stop when its signal aborts.
 * @throws The first task error. The other tasks are aborted, and no new ones start.
 */
export async function runWithConcurrency<T, R>(
  items: readonly T[],
  concurrency: number,
  signal: AbortSignal,
  task: (item: T, signal: AbortSignal) => Promise<R>,
): Promise<R[]> {
  // Aborted on the first failure, so the other tasks stop early.
  const failure = new AbortController();
  const taskSignal = AbortSignal.any([signal, failure.signal]);
  const results = new Map<number, R>();
  // Task errors in the order they happened; only the first is thrown.
  const errors: unknown[] = [];
  let next = 0;

  /** True once any task has failed. */
  const hasFailed = (): boolean => errors.length > 0;

  /** Takes items until none are left or a task has failed. */
  const worker = async (): Promise<void> => {
    while (!hasFailed() && next < items.length) {
      const index = next;
      next += 1;
      try {
        results.set(index, await task(items[index] as T, taskSignal));
      } catch (error) {
        errors.push(error);
        failure.abort();
      }
    }
  };

  await Promise.all(Array.from({ length: Math.min(concurrency, items.length) }, worker));
  if (hasFailed()) throw errors[0];
  return items.map((_, index) => results.get(index) as R);
}

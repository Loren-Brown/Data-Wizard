/** Tests for splitting columns into batches and running them in parallel (speed-up plan). */
import { describe, expect, test } from "bun:test";
import { runWithConcurrency, splitIntoBatches } from "../../../src/evaluation/batches.ts";

/**
 * Resolves after a delay, or rejects when the signal aborts.
 * @param ms - Delay.
 * @param signal - Abort signal.
 */
function wait(ms: number, signal: AbortSignal): Promise<void> {
  return new Promise((resolve, reject) => {
    const timer = setTimeout(resolve, ms);
    signal.addEventListener("abort", () => {
      clearTimeout(timer);
      reject(new Error("aborted"));
    }, { once: true });
  });
}

describe("splitIntoBatches", () => {
  test.each([
    [8, 8, [8]],
    [9, 8, [8, 1]],
    [3, 2, [2, 1]],
    [1, 8, [1]],
    [16, 8, [8, 8]],
  ])("%i columns in batches of %i → sizes %j", (count, size, sizes) => {
    const batches = splitIntoBatches(Array.from({ length: count }, (_, i) => i), size);
    expect(batches.map((batch) => batch.length)).toEqual(sizes);
    expect(batches.flat()).toEqual(Array.from({ length: count }, (_, i) => i));
  });
});

describe("runWithConcurrency", () => {
  test("returns results in input order and never runs more than the limit at once", async () => {
    let running = 0;
    let peak = 0;
    const results = await runWithConcurrency([30, 5, 20, 10, 1], 2, new AbortController().signal, async (ms, signal) => {
      running += 1;
      peak = Math.max(peak, running);
      await wait(ms, signal);
      running -= 1;
      return ms * 2;
    });
    expect(results).toEqual([60, 10, 40, 20, 2]);
    expect(peak).toBe(2);
  });

  test("a limit of 1 runs one at a time", async () => {
    const order: string[] = [];
    await runWithConcurrency(["a", "b", "c"], 1, new AbortController().signal, async (item, signal) => {
      order.push(`start ${item}`);
      await wait(5, signal);
      order.push(`end ${item}`);
    });
    expect(order).toEqual(["start a", "end a", "start b", "end b", "start c", "end c"]);
  });

  test("the first failure aborts the others, waits for them, and is the error thrown", async () => {
    const aborted: number[] = [];
    const started: number[] = [];
    let settled = 0;
    const error = await runWithConcurrency([1, 2, 3, 4], 3, new AbortController().signal, async (item, signal) => {
      started.push(item);
      try {
        if (item === 2) {
          await wait(10, signal);
          throw new Error("batch 2 failed");
        }
        await wait(500, signal);
      } catch (caught) {
        if (item !== 2) aborted.push(item);
        throw caught;
      } finally {
        settled += 1;
      }
    }).catch((caught: unknown) => caught);
    expect((error as Error).message).toBe("batch 2 failed");
    expect(aborted.sort()).toEqual([1, 3]);
    expect(started).not.toContain(4);
    expect(settled).toBe(3);
  });

  test("the caller's signal aborts every task", async () => {
    const controller = new AbortController();
    setTimeout(() => {
      controller.abort();
    }, 10);
    const error = await runWithConcurrency([1, 2], 2, controller.signal, (_item, signal) => wait(500, signal)).catch(
      (caught: unknown) => caught,
    );
    expect((error as Error).message).toBe("aborted");
  });
});

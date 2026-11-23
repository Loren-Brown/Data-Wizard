import { describe, expect, test } from "bun:test";
import { renderHook, waitFor } from "@testing-library/react";
import { usePolling } from "./usePolling";

describe("usePolling", () => {
  test("calls the function immediately on mount", () => {
    let calls = 0;
    const { unmount } = renderHook(() => usePolling(() => calls++, 10_000));
    expect(calls).toBe(1);
    unmount();
  });

  test("calls again after each interval", async () => {
    let calls = 0;
    const { unmount } = renderHook(() => usePolling(() => calls++, 20));
    await waitFor(() => expect(calls).toBeGreaterThanOrEqual(3));
    unmount();
  });

  test("stops polling after unmount", async () => {
    let calls = 0;
    const { unmount } = renderHook(() => usePolling(() => calls++, 20));
    unmount();
    const afterUnmount = calls;
    await new Promise((resolve) => setTimeout(resolve, 80));
    expect(calls).toBe(afterUnmount);
  });

  test("restarts immediately when the callback changes", () => {
    const calls: string[] = [];
    const { rerender, unmount } = renderHook(({ name }) => usePolling(() => calls.push(name), 10_000), {
      initialProps: { name: "a" },
    });
    rerender({ name: "b" });
    expect(calls).toEqual(["a", "b"]);
    unmount();
  });

  test("does not poll when disabled", async () => {
    let calls = 0;
    const { unmount } = renderHook(() => usePolling(() => calls++, 20, false));
    await new Promise((resolve) => setTimeout(resolve, 60));
    expect(calls).toBe(0);
    unmount();
  });
});

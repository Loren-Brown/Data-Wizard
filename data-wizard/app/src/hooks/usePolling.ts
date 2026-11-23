import { useEffect } from "react";

/**
 * Run `fn` now and then every `intervalMs` while mounted and enabled. Polling restarts
 * whenever `fn` changes, so memoize it with useCallback to avoid restarting on every render.
 */
export function usePolling(fn: () => unknown, intervalMs: number, enabled = true): void {
  useEffect(() => {
    if (!enabled) return;
    fn();
    const id = setInterval(fn, intervalMs);
    return () => clearInterval(id);
  }, [fn, intervalMs, enabled]);
}

export type HealthCheck = () => Promise<unknown>;

export type DependencyHealth =
  | { status: "ok"; latencyMs: number }
  | { status: "down"; error: string };

export interface HealthReport {
  status: "ok" | "degraded";
  service: string;
  dependencies: Record<string, DependencyHealth>;
}

async function runCheck(check: HealthCheck, timeoutMs: number): Promise<DependencyHealth> {
  const started = performance.now();
  let timer: ReturnType<typeof setTimeout> | undefined;
  const timeout = new Promise<never>((_, reject) => {
    timer = setTimeout(() => reject(new Error(`timed out after ${timeoutMs}ms`)), timeoutMs);
  });
  try {
    await Promise.race([check(), timeout]);
    return { status: "ok", latencyMs: Math.round(performance.now() - started) };
  } catch (err) {
    return { status: "down", error: err instanceof Error ? err.message : String(err) };
  } finally {
    clearTimeout(timer);
  }
}

export async function buildHealthReport(
  service: string,
  checks: Record<string, HealthCheck>,
  timeoutMs: number,
): Promise<HealthReport> {
  const entries = await Promise.all(
    Object.entries(checks).map(async ([name, check]) => [name, await runCheck(check, timeoutMs)] as const),
  );
  const dependencies = Object.fromEntries(entries);
  const degraded = entries.some(([, result]) => result.status === "down");
  return { status: degraded ? "degraded" : "ok", service, dependencies };
}

/** Health check for a Trino coordinator: `/v1/info` must respond and not be starting. */
export function trinoCheck(trinoUrl: string): HealthCheck {
  return async () => {
    const res = await fetch(`${trinoUrl}/v1/info`);
    if (!res.ok) throw new Error(`HTTP ${res.status} from ${trinoUrl}/v1/info`);
    const info = (await res.json()) as { starting?: boolean };
    if (info.starting) throw new Error("Trino is still starting");
  };
}

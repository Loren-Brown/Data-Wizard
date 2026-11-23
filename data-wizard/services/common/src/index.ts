import express, { type Express } from "express";
import type { AddressInfo } from "node:net";
import { z } from "zod";
import { buildHealthReport, type HealthCheck } from "./health";

export { buildHealthReport, trinoCheck } from "./health";
export type { DependencyHealth, HealthCheck, HealthReport } from "./health";
export type { Express } from "express";

export interface ServiceAppOptions {
  configure?: (app: Express) => void;
  checks?: Record<string, HealthCheck>;
  checkTimeoutMs?: number;
}

export function createServiceApp(name: string, options: ServiceAppOptions = {}): Express {
  const { configure, checks = {}, checkTimeoutMs = 2000 } = options;
  const app = express();
  app.use(express.json());
  app.get("/health", async (_req, res) => {
    const report = await buildHealthReport(name, checks, checkTimeoutMs);
    res.status(report.status === "ok" ? 200 : 503).json(report);
  });
  configure?.(app);
  app.use((_req, res) => {
    res.status(404).json({ error: "Not Found" });
  });
  return app;
}

export function parseConfig<T extends z.ZodRawShape>(
  schema: z.ZodObject<T>,
  defaultPort: number,
  env: Record<string, string | undefined> = process.env,
) {
  const full = schema.extend({ PORT: z.coerce.number().int().min(1).max(65535).default(defaultPort) });
  const result = full.safeParse(env);
  if (!result.success) {
    const issues = result.error.issues.map((i) => `${i.path.join(".")}: ${i.message}`).join("; ");
    throw new Error(`Invalid service config: ${issues}`);
  }
  return result.data;
}

export function startService(app: Express, name: string, port: number): void {
  app.listen(port, () => console.log(`[${name}] listening on http://localhost:${port}`));
}

/** Test helper: serve the app on an ephemeral port for the duration of fn. */
export async function withServer(app: Express, fn: (url: string) => Promise<void>): Promise<void> {
  const server = app.listen(0);
  await new Promise<void>((resolve) => server.once("listening", resolve));
  const { port } = server.address() as AddressInfo;
  try {
    await fn(`http://127.0.0.1:${port}`);
  } finally {
    await new Promise<void>((resolve) => server.close(() => resolve()));
  }
}

import { join } from "node:path";
import { DATABASE_DIR } from "./datasets";

function requireEnv(name: string): string {
  const value = process.env[name];
  if (!value) throw new Error(`Missing ${name}; run from data-wizard/database with a .env present`);
  return value;
}

function psqlCommand(extra: string[]): string[] {
  const runtime = process.env.DW_RUNTIME ?? "docker";
  return [
    runtime,
    "compose",
    "-f",
    join(DATABASE_DIR, "docker-compose.yml"),
    "exec",
    "-T",
    "postgres",
    "psql",
    "-v",
    "ON_ERROR_STOP=1",
    "-U",
    requireEnv("POSTGRES_USER"),
    "-d",
    requireEnv("POSTGRES_DB"),
    ...extra,
  ];
}

export async function runPsql(sql: string, stdinFile?: string): Promise<string> {
  const proc = Bun.spawn(psqlCommand(["-qAt", "-c", sql]), {
    cwd: DATABASE_DIR,
    stdin: stdinFile ? Bun.file(stdinFile) : "ignore",
    stdout: "pipe",
    stderr: "pipe",
  });
  const [stdout, stderr, code] = await Promise.all([
    new Response(proc.stdout).text(),
    new Response(proc.stderr).text(),
    proc.exited,
  ]);
  if (code !== 0) throw new Error(`psql failed (${code}): ${stderr.trim()}`);
  return stdout;
}

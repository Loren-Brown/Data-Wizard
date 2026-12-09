/**
 * Checks that every package is wired into the root Bun commands and the
 * project-wide lists that still name services one by one.
 *
 *   bun .claude/skills/check-service-registration/check.ts
 *
 * Prints one line per problem and exits 1 if there are any. Reads files only:
 * needs no install, database, or Docker. See SKILL.md for what each check means.
 */
import { existsSync, readFileSync } from "node:fs";
import { join } from "node:path";

const ROOT = join(import.meta.dir, "..", "..", "..");

/** The parts of a package.json these checks read. */
interface PackageJson {
  scripts?: Record<string, string>;
  workspaces?: unknown;
  dependencies?: Record<string, string>;
  devDependencies?: Record<string, string>;
}

/** Scripts the root commands run, by kind of package. */
const REQUIRED_SCRIPTS = {
  service: ["dev", "start", "typecheck", "lint", "test:unit"],
  app: ["dev", "typecheck", "lint", "test:unit", "build"],
  docker: ["typecheck", "lint", "test:unit"],
} as const;

const problems: string[] = [];

/**
 * Records a problem.
 * @param where - File or package the problem is in.
 * @param what - What is wrong and how to fix it.
 */
function problem(where: string, what: string): void {
  problems.push(`${where}: ${what}`);
}

/**
 * Reads a repository file, or returns "" when it is missing.
 * @param path - Path relative to the repository root.
 */
function read(path: string): string {
  const full = join(ROOT, path);
  return existsSync(full) ? readFileSync(full, "utf8") : "";
}

/**
 * Lists package folders under a folder (relative, sorted), outside node_modules.
 * The same rule as the root `--filter './data-wizard/**'` and scripts/dev/setup.sh.
 * @param folder - Folder relative to the repository root.
 */
function packagesUnder(folder: string): string[] {
  return [...new Bun.Glob(`${folder}/**/package.json`).scanSync({ cwd: ROOT })]
    .filter((path) => !path.split("/").includes("node_modules"))
    .map((path) => path.replace(/\/package\.json$/, ""))
    .sort();
}

/**
 * Returns the `NAME_PORT=value` pairs of a package's .env.example.
 * @param dir - Package folder relative to the repository root.
 */
function portsOf(dir: string): [string, string][] {
  return [...read(`${dir}/.env.example`).matchAll(/^([A-Z_]+_PORT)=(\d+)/gm)].map((match) => [match[1] ?? "", match[2] ?? ""]);
}

// --- Root package.json and lockfile --------------------------------------------

const root = JSON.parse(read("package.json")) as PackageJson;
if (root.workspaces !== undefined) problem("package.json", "has `workspaces`; remove it (each package keeps its own bun.lock)");
if (root.dependencies !== undefined || root.devDependencies !== undefined) problem("package.json", "has dependencies; the root must have none");
if (existsSync(join(ROOT, "bun.lock"))) problem("bun.lock", "a root lockfile exists; delete it");
for (const [name, filters] of [
  ["build", ["./data-wizard/**"]],
  ["start", ["./data-wizard/**"]],
  ["lint", ["./data-wizard/**", "./docker"]],
  ["test", ["./data-wizard/**", "./docker"]],
] as const) {
  const script = root.scripts?.[name] ?? "";
  for (const filter of filters) {
    if (!script.includes(`--filter '${filter}'`)) problem("package.json", `script "${name}" no longer filters '${filter}'`);
  }
}

// --- Every package ----------------------------------------------------------------

const stopSh = read("scripts/dev/stop.sh");
const dockerfile = read("docker/Dockerfile.services");
const compose = read("compose.yaml");
const seenPorts = new Map<string, string>();

for (const dir of [...packagesUnder("data-wizard"), "docker"]) {
  const kind = dir === "docker" ? "docker" : dir === "data-wizard/app" ? "app" : "service";
  const pkg = JSON.parse(read(`${dir}/package.json`)) as PackageJson;

  if (!dir.startsWith("data-wizard/services/") && kind === "service") {
    problem(dir, "packages under data-wizard/ belong in data-wizard/services/<name>/ (or are the app)");
  }
  if (!existsSync(join(ROOT, dir, "bun.lock"))) problem(dir, "no bun.lock; run `bun install` in that folder");
  for (const script of REQUIRED_SCRIPTS[kind]) {
    // --filter skips a package without the script silently.
    if (pkg.scripts?.[script] === undefined) problem(dir, `package.json has no "${script}" script`);
  }
  if (kind === "docker") continue;

  if (!existsSync(join(ROOT, dir, "bunfig.toml"))) problem(dir, "no bunfig.toml (env = false, test preload); copy one from another service");
  if (!existsSync(join(ROOT, dir, ".env.example"))) problem(dir, "no .env.example");

  // `bun start` output goes to the console and to <package>/logs/dev.log
  // (ignored by the root .gitignore; the folder is kept by logs/.gitkeep).
  if (!(pkg.scripts?.dev ?? "").includes("| tee -a logs/dev.log")) {
    problem(dir, `"dev" script doesn't pipe through \`tee -a logs/dev.log\`; copy it from another service`);
  }
  if (!existsSync(join(ROOT, dir, "logs", ".gitkeep"))) problem(dir, "no logs/.gitkeep");

  const ports = portsOf(dir).filter(([name]) => !name.startsWith("DB_"));
  if (ports.length === 0) problem(dir, ".env.example has no <NAME>_PORT");
  for (const [name, port] of ports) {
    const owner = seenPorts.get(port);
    if (owner !== undefined) problem(dir, `${name}=${port} is already used by ${owner}`);
    seenPorts.set(port, dir);
    if (!stopSh.includes(`"${dir}|${name}"`)) problem("scripts/dev/stop.sh", `PORTS has no "${dir}|${name}"`);
  }

  if (kind === "service") {
    const folder = dir.split("/").pop() ?? "";
    if (!dockerfile.includes(`COPY ${dir}/package.json ${dir}/bun.lock ${folder}/`)) {
      problem("docker/Dockerfile.services", `no COPY line for ${dir}'s package.json and bun.lock`);
    }
    if (!new RegExp(`for service in [^;]*\\b${folder}\\b`).test(dockerfile)) {
      problem("docker/Dockerfile.services", `"${folder}" is missing from the install loop`);
    }
    if (!compose.includes(`working_dir: /app/${dir}`)) problem("compose.yaml", `no container with working_dir /app/${dir}`);
  }
}

if (problems.length > 0) {
  console.log(`${String(problems.length)} problem(s):`);
  for (const line of problems) console.log(`  - ${line}`);
  process.exit(1);
}
console.log("Every package is registered: root commands, stop.sh, and Docker.");

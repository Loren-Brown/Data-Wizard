/**
 * Checks compose.yaml, the Dockerfiles, and .dockerignore without Docker
 * (Docker Compose plan): every service is there, healthy-gated in start.sh's
 * order, reachable by name, and the web server routes every service.
 */
import { describe, expect, test } from "bun:test";
import { readdirSync } from "node:fs";

const ROOT = new URL("../../", import.meta.url);

/**
 * Reads a repo file.
 * @param path - Path from the repo root.
 */
const read = (path: string): Promise<string> => Bun.file(new URL(path, ROOT)).text();

/** One compose service (only the fields checked here). */
interface ComposeService {
  image?: string;
  build?: { context: string; dockerfile: string; args?: Record<string, string> };
  working_dir?: string;
  command?: string[];
  environment?: Record<string, string>;
  ports?: string[];
  depends_on?: Record<string, { condition: string }>;
  healthcheck?: { test: string[] };
}

const compose = Bun.YAML.parse(await read("compose.yaml")) as { services: Record<string, ComposeService>; volumes: Record<string, unknown> };
const services = compose.services;

/** The backend services: compose name, folder, host variable, port. */
const BACKEND = [
  { name: "users", dir: "users", host: "USERS_HOST", port: 4001 },
  { name: "warehouse", dir: "warehouse", host: "WAREHOUSE_HOST", port: 4002 },
  { name: "agent", dir: "agent", host: "AGENT_HOST", port: 4003 },
  { name: "data-quality", dir: "dataQuality", host: "DATA_QUALITY_HOST", port: 4004 },
  { name: "transform", dir: "transform", host: "TRANSFORM_HOST", port: 4005 },
] as const;

/**
 * Returns a compose service, failing the test when it is missing.
 * @param name - Service name.
 */
function service(name: string): ComposeService {
  const found = services[name];
  if (found === undefined) throw new Error(`compose.yaml has no service ${name}`);
  return found;
}

describe("compose.yaml", () => {
  test("has postgres, every backend service, and web, each with a healthcheck", () => {
    expect(Object.keys(services).sort()).toEqual(["agent", "data-quality", "postgres", "transform", "users", "warehouse", "web"]);
    for (const entry of Object.values(services)) expect(entry.healthcheck?.test.length).toBeGreaterThan(0);
  });

  test("every service with a local image builds it, so Compose never tries to pull it from a registry", () => {
    for (const [name, entry] of Object.entries(services)) {
      if (entry.image?.endsWith(":local") !== true) continue;
      expect(entry.build, `${name} uses ${entry.image ?? ""} but has no build section`).toBeDefined();
    }
    for (const { name } of BACKEND) {
      expect(service(name).image).toBe("data-wizard-services:local");
      expect(service(name).build?.dockerfile).toBe("docker/Dockerfile.services");
    }
  });

  test("every Bun package under data-wizard/services has a compose service in its folder", () => {
    const dirs = readdirSync(new URL("data-wizard/services/", ROOT), { withFileTypes: true })
      .filter((entry) => entry.isDirectory())
      .map((entry) => entry.name)
      .filter((dir) => Bun.file(new URL(`data-wizard/services/${dir}/package.json`, ROOT)).size > 0);
    for (const dir of dirs) {
      const match = Object.values(services).find((entry) => entry.working_dir === `/app/data-wizard/services/${dir}`);
      expect(match, `no compose service runs data-wizard/services/${dir}`).toBeDefined();
    }
  });

  test("services bind 0.0.0.0, listen on their port, and reach each other and the database by name", () => {
    for (const { name, host, port } of BACKEND) {
      const env = service(name).environment ?? {};
      expect(env[host]).toBe("0.0.0.0");
      expect(service(name).healthcheck?.test.join(" ")).toContain(`127.0.0.1:${String(port)}`);
      for (const [key, value] of Object.entries(env)) {
        if (key === "CORS_ORIGIN") continue; // the browser's origin, not a container address
        expect(value, `${name}.${key}`).not.toMatch(/localhost|127\.0\.0\.1/);
      }
      if ("DB_HOST" in env) expect(env.DB_HOST).toBe("postgres");
      for (const [key, value] of Object.entries(env)) {
        if (key.endsWith("_SERVICE_URL")) expect(value, `${name}.${key}`).toMatch(/^http:\/\/[a-z-]+:\d{4}$/);
      }
    }
  });

  test("start order matches start.sh: each service waits for the one before it to be healthy", async () => {
    const startSh = await read("start.sh");
    const order = [...startSh.matchAll(/scripts\/dev\/services\/([a-z-]+)\/run\.sh/g)].map((match) => match[1]);
    expect(order).toEqual(BACKEND.map((entry) => entry.name));
    const chain = ["postgres", ...order, "web"];
    for (let index = 1; index < chain.length; index += 1) {
      const name = chain[index] ?? "";
      expect(service(name).depends_on?.[chain[index - 1] ?? ""]?.condition, `${name} depends on ${chain[index - 1] ?? ""}`).toBe("service_healthy");
    }
  });

  test("postgres: the dev init scripts and datasets, a volume, the demo address by name, published on 127.0.0.1:5433", () => {
    const postgres = service("postgres") as ComposeService & { volumes?: string[] };
    expect(postgres.image).toBe("postgres:18.7-alpine");
    for (const volume of ["./scripts/dev/databases/sql:/docker-entrypoint-initdb.d:ro", "./Assignment Notes/Example Datasets:/datasets:ro", "pgdata:/var/lib/postgresql"]) {
      expect(postgres.volumes).toContain(volume);
    }
    expect(postgres.environment?.DEMO_WAREHOUSE_ADDRESS).toBe("postgresql://admin@postgres:5432/demo-warehouse");
    expect(postgres.ports).toEqual(["127.0.0.1:${DATA_WIZARD_DB_PORT:-5433}:5432"]);
    expect(compose.volumes).toHaveProperty("pgdata");
  });

  test("web: routes every service by name, builds the app with same-origin URLs, published on 127.0.0.1:8080", async () => {
    const web = service("web");
    expect(web.ports).toEqual(["127.0.0.1:${DATA_WIZARD_PORT:-8080}:8080"]);
    const routes = web.environment?.WEB_ROUTES ?? "";
    for (const { name, port } of BACKEND) {
      const prefix = name === "data-quality" ? "/data-quality" : `/${name}`;
      expect(routes).toContain(`${prefix}=http://${name}:${String(port)}`);
    }
    const required = [...(await read("data-wizard/app/src/config.ts")).matchAll(/"(PUBLIC_[A-Z_]+_SERVICE_URL)"/g)].map((m) => m[1] ?? "");
    expect(required.length).toBe(5);
    for (const name of required) expect(web.build?.args?.[name], name).toBe("/");
  });

  test("the encryption key and ports can be overridden", async () => {
    const text = await read("compose.yaml");
    expect(text).toContain("${AGENT_SETTINGS_ENCRYPTION_KEY:-");
    expect(service("users").environment?.CORS_ORIGIN).toBe("http://localhost:${DATA_WIZARD_PORT:-8080}");
  });
});

describe("images and .dockerignore", () => {
  test("every image is pinned to an exact version", async () => {
    for (const file of ["docker/Dockerfile.services", "docker/Dockerfile.web"]) {
      const froms = [...(await read(file)).matchAll(/^FROM\s+(\S+)/gm)].map((match) => match[1] ?? "");
      expect(froms.length).toBeGreaterThan(0);
      for (const image of froms) expect(image, `${file}: ${image}`).toMatch(/:\d+\.\d+\.\d+(-[a-z]+)?$/);
    }
  });

  test("the web build sets every PUBLIC_ variable the app reads (no .env reaches the image)", async () => {
    const names = new Set([...(await read("data-wizard/app/src/config.ts")).matchAll(/process\.env\.(PUBLIC_[A-Z_]+)/g)].map((m) => m[1] ?? ""));
    expect(names.size).toBeGreaterThanOrEqual(7);
    const dockerfile = await read("docker/Dockerfile.web");
    for (const name of names) expect(dockerfile, name).toMatch(new RegExp(`\\b${name}=`));
  });

  test("the web build links the landing page's README to the project repository", async () => {
    expect(await read("docker/Dockerfile.web")).toContain("PUBLIC_REPOSITORY_URL=https://github.com/Loren-Brown/Data-Wizard/blob/main");
  });

  test(".dockerignore leaves out node_modules, .env files, build output, and git", async () => {
    const lines = (await read(".dockerignore")).split("\n").map((line) => line.trim());
    for (const pattern of ["**/node_modules", "**/.env", "**/dist", ".git"]) expect(lines).toContain(pattern);
    // .env.example must still reach the images (the services load it).
    expect(lines).not.toContain("**/.env*");
  });
});

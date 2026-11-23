import { afterEach, beforeEach, describe, expect, test } from "bun:test";
import { chmodSync, existsSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";

const LIB = join(import.meta.dir, "lib.sh");

let binDir: string;
let workDir: string;

function stub(name: string, body: string): void {
  const path = join(binDir, name);
  writeFileSync(path, `#!/bin/bash\n${body}\n`);
  chmodSync(path, 0o755);
}

function run(snippet: string, env: Record<string, string> = {}) {
  const proc = Bun.spawnSync(["/bin/bash", "-c", `source "${LIB}"; ${snippet}`], {
    env: { PATH: `${binDir}:/usr/bin:/bin`, HOME: workDir, ...env },
    cwd: workDir,
  });
  return {
    code: proc.exitCode,
    out: proc.stdout.toString() + proc.stderr.toString(),
  };
}

beforeEach(() => {
  binDir = mkdtempSync(join(tmpdir(), "dw-bin-"));
  workDir = mkdtempSync(join(tmpdir(), "dw-work-"));
});

afterEach(() => {
  rmSync(binDir, { recursive: true, force: true });
  rmSync(workDir, { recursive: true, force: true });
});

describe("dw_require_bun", () => {
  test("succeeds when bun is on PATH", () => {
    stub("bun", "exit 0");
    expect(run("dw_require_bun").code).toBe(0);
  });

  test("fails with install instructions when bun is missing", () => {
    const result = run("dw_require_bun");
    expect(result.code).not.toBe(0);
    expect(result.out).toContain("brew install oven-sh/bun/bun");
  });
});

describe("dw_detect_runtime", () => {
  test("selects docker when docker compose is available", () => {
    stub("docker", "exit 0");
    stub("podman", "exit 0");
    const result = run('dw_detect_runtime && echo "rt=$DW_RUNTIME"');
    expect(result.out).toContain("rt=docker");
  });

  test("falls back to podman when docker is missing", () => {
    stub("podman", "exit 0");
    const result = run('dw_detect_runtime && echo "rt=$DW_RUNTIME"');
    expect(result.out).toContain("rt=podman");
  });

  test("honors CONTAINER_RUNTIME override", () => {
    stub("docker", "exit 0");
    stub("podman", "exit 0");
    const result = run('dw_detect_runtime && echo "rt=$DW_RUNTIME"', {
      CONTAINER_RUNTIME: "podman",
    });
    expect(result.out).toContain("rt=podman");
  });

  test("fails with install instructions when no runtime is found", () => {
    const result = run("dw_detect_runtime");
    expect(result.code).not.toBe(0);
    expect(result.out).toContain("brew install");
  });
});

describe("dw_ensure_env", () => {
  test("copies .env.example when .env is missing", () => {
    writeFileSync(join(workDir, ".env.example"), "A=1\n");
    expect(run(`dw_ensure_env "${workDir}"`).code).toBe(0);
    expect(readFileSync(join(workDir, ".env"), "utf8")).toBe("A=1\n");
  });

  test("never overwrites an existing .env", () => {
    writeFileSync(join(workDir, ".env.example"), "A=1\n");
    writeFileSync(join(workDir, ".env"), "A=secret\n");
    run(`dw_ensure_env "${workDir}"`);
    expect(readFileSync(join(workDir, ".env"), "utf8")).toBe("A=secret\n");
  });
});

describe("dw_ensure_network", () => {
  const callLog = () => join(workDir, "calls.log");

  test("creates the network when it does not exist", () => {
    stub(
      "podman",
      `echo "$@" >> "${callLog()}"; if [ "$2" = "inspect" ]; then exit 1; fi; exit 0`,
    );
    run("DW_RUNTIME=podman dw_ensure_network");
    expect(readFileSync(callLog(), "utf8")).toContain("network create data-wizard-net");
  });

  test("does nothing when the network already exists", () => {
    stub("podman", `echo "$@" >> "${callLog()}"; exit 0`);
    run("DW_RUNTIME=podman dw_ensure_network");
    expect(existsSync(callLog())).toBe(true);
    expect(readFileSync(callLog(), "utf8")).not.toContain("network create");
  });
});

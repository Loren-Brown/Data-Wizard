# scripts/

Shared bash helpers for every Data Wizard setup script (`setup.sh`,
`database/scripts/*`, `trino/scripts/*`).

## Usage
```bash
source "$(dirname "$0")/../../scripts/lib.sh"
dw_require_bun
dw_detect_runtime
dw_ensure_runtime_ready
dw_compose -f docker-compose.yml up -d
```

## Interface
| Function | Purpose |
| --- | --- |
| `dw_require_bun` | Exit with Homebrew install instructions if `bun` is missing. |
| `dw_detect_runtime` | Set `DW_RUNTIME` to `docker` (if `docker compose` works) or `podman`. `CONTAINER_RUNTIME` overrides. |
| `dw_ensure_runtime_ready` | Start the podman machine if needed and verify `<runtime> compose` works. |
| `dw_compose ...` | Run `<runtime> compose ...`. |
| `dw_ensure_network` | Create the shared external network (`DW_NETWORK`, default `data-wizard-net`) if missing. |
| `dw_ensure_env <dir>` | Copy `<dir>/.env.example` to `<dir>/.env` if `.env` is missing. Never overwrites. |
| `dw_load_env <dir>` | Export variables from `<dir>/.env`. |
| `dw_wait_for <desc> <secs> <cmd...>` | Poll a command until it succeeds or times out. |
| `dw_log` / `dw_warn` / `dw_die` | Prefixed logging; `dw_die` exits 1. |

## Tests
`bun test` in this directory runs `lib.test.ts`, which sources `lib.sh` in a subshell with a
controlled `PATH` of stub binaries. See [plan.md](plan.md) for the agreed test cases.

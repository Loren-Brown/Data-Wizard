# scripts/lib.sh - Initial Test Cases

Shared bash helpers sourced by `setup.sh`, `database/scripts/*`, and `trino/scripts/*`.
Tests live in `lib.test.ts` and run each helper in a subshell with a controlled `PATH`
populated by stub binaries.

## dw_require_bun
- [ ] Succeeds silently when `bun` is on `PATH`.
- [ ] Exits non-zero and prints Homebrew install instructions when `bun` is missing.

## dw_detect_runtime
- [ ] Selects `docker` when `docker compose` is available.
- [ ] Falls back to `podman` when docker is missing.
- [ ] Honors a `CONTAINER_RUNTIME` override.
- [ ] Exits non-zero with install instructions when no runtime is found.

## dw_ensure_env
- [ ] Copies `.env.example` to `.env` when `.env` is missing.
- [ ] Never overwrites an existing `.env`.

## dw_ensure_network
- [ ] Creates `data-wizard-net` when it does not exist.
- [ ] Does nothing when the network already exists.

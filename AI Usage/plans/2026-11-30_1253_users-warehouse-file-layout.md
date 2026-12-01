# Plan: Users and Warehouse Services File Layout

- **Created:** 2026-11-30 12:53 PST · **Revised:** 2026-11-30 (decisions; see §6)
- **Status:** IMPLEMENTED (2026-11-30). A manual `./restart.sh` check is pending; see §7.
- **Source:** the developer's request (2026-11-30): bring the users and warehouse services in line with the Service File Organization rule (`.claude/rules/backend.md`).
- **Builds on:** `2026-11-30_1230_data-quality-prompt-folder.md` (IMPLEMENTED), the reference layout.
- **Scope:** `data-wizard/services/users/` and `data-wizard/services/warehouse/` only. The agent service, the data quality service, and the app are not changed.
- **Spec check:** the services' `SPEC.md` files and the root `SPEC.md`. There is no behaviour change: the same endpoints, responses, config, and data. This is a file move only.

---

## 1. High level change description

### Where they stand against the rule

| Rule point | users | warehouse |
|---|---|---|
| Root holds only the fixed files (`server`, `app`, `config`, `http`, `validation`, `types`, `handlers/`) | 3 extra files: `repository.ts`, `postgres-repository.ts`, `secret-box.ts` | 3 extra files: `users-client.ts`, `warehouse-gateway.ts`, `sql-warehouse-gateway.ts` |
| `clients/` for calls to other services | n/a (calls no service) | `users-client.ts` sits at the root |
| `storage/` for repositories and their `Bun.sql` implementations | Both files at the root | n/a (owns no data) |
| Feature folders named for the job | n/a | The warehouse access code (interface plus `Bun.sql` implementation) sits at the root |
| No catch-all folders; split mixed or 300+ line files | OK (largest is `postgres-repository.ts`, 261 lines, one job) | OK (largest is `sql-warehouse-gateway.ts`, 244 lines, one job) |
| `tests/unit/` mirrors `src/` | Flat: handler tests sit next to config and http tests | Flat |
| README "Code layout" table matches `src/` | Yes (needs new paths) | Yes (needs new paths) |
| `prompts/`, `scripts/` | n/a | n/a |

Both services are small and already well split, so the change is moves only. No file is split, and no logic changes.

### Target layout

**users**
```text
src/
  server.ts  app.ts  config.ts  http.ts  validation.ts  types.ts
  secret-box.ts            stays: a lone file with no sibling (decision 1)
  handlers/                unchanged
  storage/
    repository.ts          UsersRepository interface
    postgres-repository.ts its Bun.sql implementation
tests/unit/
  config.test.ts  http.test.ts  openapi.test.ts  secret-box.test.ts
  handlers/                agent-settings, connections, health, preferences, user tests
tests/integration/         unchanged (flat; the rule asks only unit tests to mirror src/)
```

**warehouse**
```text
src/
  server.ts  app.ts  config.ts  http.ts  validation.ts  types.ts
  handlers/                unchanged
  clients/
    users-client.ts        decision 3
  gateway/                 decision 2: reading customer warehouses
    warehouse-gateway.ts   WarehouseGateway interface
    sql-warehouse-gateway.ts  Bun.sql implementation
tests/unit/
  config.test.ts  http.test.ts  openapi.test.ts
  handlers/                data, description, health, warehouses tests
  clients/                 users-client.test.ts
  gateway/                 quote-identifier.test.ts
tests/integration/         unchanged
```

### How
- **Moves:** `git mv` for every file. Relative imports are rewritten from an old-path → new-path map, the same way as for the data quality service.
- **Proof of no behaviour change:** each service's unit and integration suites must pass with the **same test counts** before and after, with only import lines changed in tests.
- **Callers:** no other service imports these files (they talk over HTTP), so nothing outside the two folders changes. Only the docs that mention `src/…` paths change.

---

## 2. Change implementation checklist

**users**
- [x] Record the test counts: `bun run check` and `bun run test:integration`.
- [x] `git mv` `repository.ts` and `postgres-repository.ts` → `src/storage/`. Rewrite imports in `src/` and `tests/`.
- [x] `git mv` the handler tests → `tests/unit/handlers/`. Rewrite imports.
- [x] README: update the Code layout table (new paths; note that `secret-box.ts` stays at the root as a lone file) and the paths in the Tests table and the key-encryption paragraph.

**warehouse**
- [x] Record the test counts.
- [x] `git mv` `users-client.ts` → `src/clients/`, and `warehouse-gateway.ts`, `sql-warehouse-gateway.ts` → `src/gateway/`. Rewrite imports.
- [x] `git mv` the handler tests → `tests/unit/handlers/`, `users-client.test.ts` → `tests/unit/clients/`, `quote-identifier.test.ts` → `tests/unit/gateway/`. Rewrite imports.
- [x] README: update the Code layout and Tests tables, and any `src/…` mention in the Safety model section.

**Shared**
- [x] `grep` the repo for the old paths: READMEs, `DEPENDENCIES.md`, `scripts/dev/`, plans excluded.
- [x] Plan: set `Status: IMPLEMENTED` and add notes. Add a prompt-history row.
- [x] No new dependencies, scripts, env variables, or ports, so `setup.sh`, `start.sh`, `stop.sh`, and `DEPENDENCIES.md` don't change.

---

## 3. High level test change description

No new tests and no changed assertions: this is a move, and the existing suites are the proof that behaviour is unchanged.
- Test files move to mirror `src/`: `tests/unit/handlers/`, and in warehouse also `clients/` and `gateway/`. Only their import paths change.
- `tests/helpers/` stays where it is. Helper imports change only where a helper imports a moved `src/` file (`in-memory-repository.ts`, `fakes.ts`, `http-helpers.ts`).
- Pass criteria for each service: typecheck and lint clean, and the same number of unit and integration tests passing as before the move.

## 4. Test change edge case summary

- **A missed import:** typecheck fails. It runs first in `bun run check`.
- **A test file silently not found after its move:** caught by comparing the test counts before and after. Bun only finds `*.test.ts`, and the moved files keep their names.
- **Case-only renames:** none planned. The repo has `core.ignorecase=true`, so case-only renames would need `git mv -f`.
- **Integration tests** read `.env.example` through `tests/helpers/setup-env.ts` by a path relative to that helper. The helper doesn't move, so the path holds.
- **The `openapi.test.ts` route checks** import `app.ts`, which doesn't move. They must still pass.
- **Services that run** (`./restart.sh`) must start and pass health checks. Their run scripts point at `src/server.ts`, which doesn't move. Checked by hand.

## 5. Test change implementation checklist

- [x] users: record the counts, move, then `bun run check` and `bun run test:integration`. The counts must match.
- [x] warehouse: the same.
- [x] Check the data quality, agent, and app suites are unaffected (spot run; they don't import these files).
- [x] Docs: the Tests tables in both service READMEs (paths only).
- [ ] Manual: `./restart.sh`, and check the Status page shows both services healthy (for the developer: the sandbox can't run the services).

---

## 6. Decisions (2026-11-30)

| # | Question | Answer | Effect on the plan |
|---|---|---|---|
| 1 | users `secret-box.ts` | **Leave it at the root** | Not moved |
| 2 | Warehouse gateway folder | **`gateway/`** | A feature folder named for the job |
| 3 | One file in a common folder | **`clients/` can hold one file; the two-file rule was removed from `backend.md`** | `users-client.ts` → `clients/`. No rule edit needed. |
| 4 | Handler tests | **Move them to `tests/unit/handlers/`** | `tests/unit/` mirrors `src/` |

## 7. Implementation notes

- **Moves:** made with `git mv` (the renames are staged). Imports were rewritten from an old → new path map. The diff's only non-`import` lines are the closing lines of multi-line imports.
- **Test counts, identical before and after:**

  | Service | Unit | Integration |
  |---|---|---|
  | users | 105 pass | 11 pass, 1 fail |
  | warehouse | 88 pass | 16 pass |

  Typecheck and lint are clean.
- **The one users integration failure** was there before the move and is unrelated: test 18 expects the default user's `devMode` to be `false`, but the live `data-wizard` database has it `true` (a saved preference).
- **Other services unaffected:** agent (122), data quality (155), and app (184) unit tests pass.
- **Docs:** both READMEs' Code layout tables (with the reason for `secret-box.ts` at the root and for `gateway/`) and their Tests tables were updated. No other doc referenced the old paths.
- **Still to do (manual):** `./restart.sh`, then check the Status page.

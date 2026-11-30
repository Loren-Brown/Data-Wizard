# Git Hooks

`setup.sh` turns on the project's committed git hooks in `.githooks/` by setting `git config core.hooksPath .githooks` for this clone. The root `./setup.sh` runs it first. It is safe to re-run, and it does nothing outside a git repository.

```mermaid
flowchart LR
  commit["git commit"] --> hook[".githooks/pre-commit"]
  hook --> find["components with staged changes<br/>(Bun packages under data-wizard/)"]
  find --> check["bun run check<br/>typecheck · lint · unit tests"]
  check --> build["bun run build<br/>(packages with a build script)"]
  build --> ok{"all pass?"}
  ok -- yes --> done["commit made"]
  ok -- no --> blocked["commit blocked; failing output shown"]
```

## pre-commit

- **What it checks:** each **component** with staged changes. A component is any Bun package under `data-wizard/` (a folder with a `package.json`, outside `node_modules`), so a new service is picked up without editing the hook.
- **Per component:** `bun run check` (typecheck, lint, unit tests), then `bun run build` when the package has a `build` script (today only the app).
- **Integration tests are not run:** they need the Postgres container and running services.
- **Speed:** a few seconds per service. The app takes about 20 s because of its build.
- **Working tree:** the checks run on the working tree, so unstaged edits in a changed component are included. The hook prints a warning when there are some.
- **Missing dependencies:** a component without `node_modules` fails with "Run ./setup.sh first."

| Command | Effect |
|---|---|
| `git commit` | Checks the components with staged changes |
| `DW_HOOK_ALL=1 git commit` | Checks every component |
| `git commit --no-verify` | Skips the hook once |
| `./.githooks/pre-commit` | Runs the checks by hand, without committing |
| `git config --unset core.hooksPath` | Turns the hooks off for this clone |

## Dependencies

Git, Bash (macOS's built-in 3.2 is enough), and Bun. Each component's own dev dependencies supply TypeScript, ESLint, and its test tools.

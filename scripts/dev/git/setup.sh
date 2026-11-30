#!/usr/bin/env bash
# Turns on the project's git hooks: points git at the committed .githooks/
# folder (git config core.hooksPath .githooks, this clone only) and makes the
# hooks executable. Safe to re-run.
#
# Hooks:
#   .githooks/pre-commit   typecheck, lint, unit tests (and the app build) for
#                          every component with staged changes
# Skip once with `git commit --no-verify`. Turn off with
# `git config --unset core.hooksPath`.
set -euo pipefail

ROOT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")/../../.." && pwd)"

if ! git -C "$ROOT_DIR" rev-parse --is-inside-work-tree >/dev/null 2>&1; then
  echo "Not a git repository: skipping git hooks."
  exit 0
fi

chmod +x "$ROOT_DIR"/.githooks/*
git -C "$ROOT_DIR" config core.hooksPath .githooks
echo "Git hooks on: core.hooksPath = .githooks (pre-commit checks changed components)."

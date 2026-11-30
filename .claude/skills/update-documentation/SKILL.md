---
name: update-documentation
description: Update documentation when tests, interfaces, environment variables, configs, UI, or service behavior changes.
---

## When to Use
Use this skill after modifying service code, service tests, UI Code, UI test, routes, configuration schemas, or deployment settings.

## Steps
1. Inspect recent changes (`git diff` or modified service files) to identify changed endpoints, inputs/outputs, tests, flags, or dependencies.
2. Locate matching documentation files (such as `README.md`, service docs, or runbooks).
3. Update only the sections affected by the changes, matching the existing tone and formatting.
4. Remove outdated parameters or steps rather than appending conflicting notes.
5. Summarize every documentation file and section updated.
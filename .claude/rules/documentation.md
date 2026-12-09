# Documentation Rules

## What needs its own documentation
- Backend Interfaces
- Backend Services
- Frontend Components
- Frontend Services
- Frontend Views
- Frontend Routing
- Project Setup Scripts
- Test Suites

## Doc Structure
- Use `README.md` for high level documentation
- All `README.md` files should include the following:
  - High level summary of the component, service, or interface features
  - Mermaid diagram if appropriate
  - Low level summary of major features
  - Summary of dependencies

## Removing or renaming things
- When a script, command, file, folder, package script, environment variable, or endpoint is removed or renamed, search the whole repository for references to the old name in the same change (e.g. `git grep -n "<old name>"`).
- Update every hit: READMEs and other docs, code comments, error and warning messages ("Start it with …"), `.env.example` comments, config files (`.vscode/`, `.gitignore`, `.dockerignore`, `.githooks/`), and `.claude/rules/`.
- Leave `AI Usage/` alone: plans and prompt history are a record of what was true at the time.
- List the references you updated in your summary of the change.


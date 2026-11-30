# Test Suite Rules

## General
- Test files always live in a `tests/` subdirectory next to the code they test (e.g. `src/layout/AppLayout.tsx` → `src/layout/tests/AppLayout.test.tsx`)
- Shared test setup and helpers live in the package's top-level `test/` folder, not in `tests/`
- All services require their own unit test suites
- All custom frontend components require their own unit test suites

## Frontend Unit Tests
- All frontend custom components

## Backend Unit Test
- Services require unit tests that cover interfaces
- Services require unit tests that cover major 
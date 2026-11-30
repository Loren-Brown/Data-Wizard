# Test Suite

Tests run with `bun test` in a browser-like DOM from happy-dom. Test files live in a `tests/` folder next to the code they test, e.g. `src/layout/tests/AppLayout.test.tsx` tests `src/layout/AppLayout.tsx`. Files are named `*.test.ts` or `*.test.tsx`. This folder (`test/`) holds only the shared setup and helpers.

```sh
bun test                 # all tests
bun test src/layout      # one folder
bun run check            # typecheck + lint + tests
```

## Setup (preloaded by `bunfig.toml`, in this order)

| File | Purpose |
|---|---|
| `setup-env.ts` | Loads `.env.example`, the same committed defaults `bun run dev` uses. Values already set in the shell are kept. `bunfig.toml` sets `env = false`, so Bun never auto-loads your personal `.env` into tests. |
| `setup-dom.ts` | Registers the happy-dom globals at a 1280×800 viewport. Must load before Testing Library. |
| `setup-testing-library.ts` | After each test: unmounts rendered trees, clears `localStorage`, and resets the viewport to desktop. |
| `happy-dom.d.ts` | Type for `window.happyDOM.setViewport`. |

## Helpers (`helpers.tsx`)

| Helper | Use |
|---|---|
| `renderApp({ route, signedInAs, client, warehouseClient })` | Renders the full route table in a memory router with all providers. Returns the router (for checking the current path) and both mock clients. |
| `renderWithProviders(element, options)` | Renders one element inside the providers and a router. |
| `setViewportWidth(width)`, `MOBILE_WIDTH` | Resizes the viewport. Ant Design's breakpoint hook reacts to it, so no mocking is needed. |
| `ANALYST`, `ENGINEER` | Mock seed users with dev mode off and on |
| `captureRejection(promise)` | Returns a promise's rejection reason, and fails the test if it resolves. |
| `withUnavailableStorage(run)` | Runs code while `localStorage` throws on every access. In happy-dom, mocking `Storage.prototype` stops working once storage has been used, so the whole object is swapped. |
| `LOREN` | The database's default user (dark mode on, dev mode off) |

The helpers render with `motion={false}` because happy-dom never fires animation-end events, which would leave closed dialogs and dropdowns in the DOM.

## Coverage

| Suite | Plan cases |
|---|---|
| `src/services/user/tests/mock-user-client.test.ts` | 1–3, default user, connections, health |
| `src/services/user/tests/http-user-client.test.ts` | Users plan 22–25 |
| `src/state/tests/open-ai-key-storage.test.ts` | Users plan 27 (storage layer) |
| `src/components/connections-modal/tests/ConnectionsModal.test.tsx` | Connections view: list, add, edit, delete, errors |
| `src/state/tests/SessionContext.test.tsx` | 4–9; users plan 26 (email storage, restore, legacy key); storage unavailable; failed restore |
| `src/tests/router.test.tsx` | 10–13, dev mode turned off on `/status`, no sign-in flash on restore |
| `src/layout/tests/AppLayout.test.tsx` | 14–18, drawer closes when widened |
| `src/components/user-settings-menu/tests/UserSettingsMenu.test.tsx` | 19–21; users plan 28 (full-name label) |
| `src/views/sign-in/tests/SignInView.test.tsx` | 22–25, client failure, default-user hint |
| `src/views/landing/tests/LandingView.test.tsx` | 26 |
| `src/theme/tests/theme.test.tsx` | 27, motion switch |
| `src/components/open-ai-key-modal/tests/OpenAiKeyModal.test.tsx` | Open AI Key form (originally cases 28–33; now browser storage); users plan 27 |
| `src/tests/config.test.ts` | Env defaults and explicit values |
| `src/services/health/tests/useServiceHealth.test.tsx` | Health polling and toasts |
| `src/views/status/tests/StatusView.test.tsx` | Status page lines, dots, and interval; warehouse plan 20 |
| `src/services/warehouse/tests/http-warehouse-client.test.ts` | Warehouse plan 19 |
| `src/services/warehouse/tests/mock-warehouse-client.test.ts` | Mock warehouse fixtures and 404s |
| `src/views/explorer/tests/ExplorerView.test.tsx` | Warehouse plan 21–24, stale replies |

## Dependencies
- `@testing-library/react`, `@testing-library/user-event`, `@testing-library/dom`
- `@happy-dom/global-registrator`

# Test Suite

Tests run with `bun test` in a browser-like DOM from happy-dom. Test files live in a `tests/` folder next to the code they test, e.g. `src/layout/tests/AppLayout.test.tsx` tests `src/layout/AppLayout.tsx`. Files are named `*.test.ts` or `*.test.tsx`. Shared setup and helpers live in `tests/helpers/`; Bun only runs `*.test.*` files, so nothing there runs as a test. Helpers must never be named like a test file.

```sh
bun test                 # all tests
bun test src/layout      # one folder
bun run check            # typecheck + lint + tests
```

## Setup (preloaded by `bunfig.toml`, in this order)

| File | Purpose |
|---|---|
| `helpers/setup-env.ts` | Loads `.env.example`, the same committed defaults `bun run dev` uses. Values already set in the shell are kept. `bunfig.toml` sets `env = false`, so Bun never auto-loads your personal `.env` into tests. |
| `helpers/setup-dom.ts` | Registers the happy-dom globals at a 1280×800 viewport. Must load before Testing Library. |
| `helpers/setup-testing-library.ts` | After each test: unmounts rendered trees, clears `localStorage`, and resets the viewport to desktop. |
| `helpers/happy-dom.d.ts` | Type for `window.happyDOM.setViewport`. |

## Helpers (`helpers/helpers.tsx`)

| Helper | Use |
|---|---|
| `renderApp({ route, signedInAs, client, warehouseClient, agentClient, dataQualityClient, transformClient, download })` | Renders the full route table in a memory router with all providers. The default mock warehouse serves the default mock transform client's virtual tables, and `download` receives exported files instead of a browser download. Returns the router (for checking the current path) and the mock clients. |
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
| `src/services/user/tests/mock-user-client.test.ts` | 1–3, default user, connections, health, agent settings (agent plan 11) |
| `src/services/user/tests/http-user-client.test.ts` | Users plan 22–25; agent settings (agent plan 11) |
| `src/components/connections-modal/tests/ConnectionsModal.test.tsx` | Connections view: list, add, edit, delete, errors |
| `src/state/tests/SessionContext.test.tsx` | 4–9; users plan 26 (email storage, restore, legacy key); storage unavailable; failed restore |
| `src/tests/router.test.tsx` | 10–13, dev mode turned off on `/status`, no sign-in flash on restore |
| `src/layout/tests/AppLayout.test.tsx` | 14–18, drawer closes when widened |
| `src/components/user-settings-menu/tests/UserSettingsMenu.test.tsx` | 19–21; users plan 28 (full-name label) |
| `src/views/sign-in/tests/SignInView.test.tsx` | 22–25, client failure, default-user hint |
| `src/views/landing/tests/LandingView.test.tsx` | The root README as the landing page (its first heading, GitHub links, the old placeholder gone) |
| `src/components/markdown-document/tests/MarkdownDocument.test.tsx` | Markdown reader: headings, emphasis, nested lists, task checkboxes, link rewriting (repo paths → GitHub in a new tab, anchors and mailto kept), raw HTML shown as text |
| `src/theme/tests/theme.test.tsx` | 27, motion switch |
| `src/components/open-ai-key-modal/tests/OpenAiKeyModal.test.tsx` | Open Router Key form: model picker, key saved through the users service, hint, remove, load and save errors (agent plan cases 12–16) |
| `src/tests/config.test.ts` | Env defaults and explicit values |
| `src/services/health/tests/useServiceHealth.test.tsx` | Health polling and toasts |
| `src/views/status/tests/StatusView.test.tsx` | Status page lines, dots, and interval; warehouse plan 20; the agent service line and outage; the data quality line (data quality plan 31) |
| `src/services/agent/tests/http-agent-client.test.ts` | Agent health: URL, 200 and 503, never rejects |
| `src/services/agent/tests/mock-agent-client.test.ts` | Mock agent health |
| `src/services/data-quality/tests/http-data-quality-client.test.ts` | Data quality plan 31 (client paths, errors, health) |
| `src/services/data-quality/tests/mock-data-quality-client.test.ts` | Mock data quality results |
| `src/views/explorer/tests/ExplorerQuality.test.tsx` | Data quality plan 3 and 25–30 (stored results, right-click Evaluate, spinners, colours, hover, errors, switching tables) |
| `src/views/explorer/tests/ExplorerTransform.test.tsx` | Transform service plan: the Original / Virtual toggle and its styling, Fix, the draft banner, Approve and Rollback, Reset, Export, dots hidden in Virtual, no SQL shown |
| `src/state/tests/TransformContext.test.tsx` | Transform state: fix, approve, rollback, revisions, failure toasts, export downloads |
| `src/services/transform/tests/http-transform-client.test.ts` | Transform client paths, errors, export file, health |
| `src/services/transform/tests/mock-transform-client.test.ts` | Mock transform rules and virtual tables |
| `src/services/warehouse/tests/http-warehouse-client.test.ts` | Warehouse plan 19 |
| `src/services/warehouse/tests/mock-warehouse-client.test.ts` | Mock warehouse fixtures and 404s |
| `src/views/explorer/tests/ExplorerView.test.tsx` | Warehouse plan 21–24, stale replies |

## Dependencies
- `@testing-library/react`, `@testing-library/user-event`, `@testing-library/dom`
- `@happy-dom/global-registrator`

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
| `setup-env.ts` | Loads `.env.example`, the same committed defaults `bun run dev` uses. Values already set in the shell are kept, and your personal `.env` is never loaded. |
| `setup-dom.ts` | Registers the happy-dom globals at a 1280×800 viewport. Must load before Testing Library. |
| `setup-testing-library.ts` | After each test: unmounts rendered trees, clears `localStorage`, and resets the viewport to desktop. |
| `happy-dom.d.ts` | Type for `window.happyDOM.setViewport`. |

## Helpers (`helpers.tsx`)

| Helper | Use |
|---|---|
| `renderApp({ route, signedInAs, client })` | Renders the full route table in a memory router with all providers. Returns the router (for checking the current path) and the mock client. |
| `renderWithProviders(element, options)` | Renders one element inside the providers and a router. |
| `setViewportWidth(width)`, `MOBILE_WIDTH` | Resizes the viewport. Ant Design's breakpoint hook reacts to it, so no mocking is needed. |
| `ANALYST`, `ENGINEER` | Seed users with dev mode off and on. |
| `captureRejection(promise)` | Returns a promise's rejection reason, and fails the test if it resolves. |

The helpers render with `motion={false}` because happy-dom never fires animation-end events, which would leave closed dialogs and dropdowns in the DOM.

## Coverage

| Suite | Plan cases |
|---|---|
| `src/services/user/tests/mock-user-client.test.ts` | 1–3a |
| `src/state/tests/SessionContext.test.tsx` | 4–9, saveApiKey, storage unavailable, failed restore |
| `src/tests/router.test.tsx` | 10–13, dev mode turned off on `/status`, no sign-in flash on restore |
| `src/layout/tests/AppLayout.test.tsx` | 14–18, drawer closes when widened |
| `src/components/user-settings-menu/tests/UserSettingsMenu.test.tsx` | 19–21 |
| `src/views/sign-in/tests/SignInView.test.tsx` | 22–25, client failure |
| `src/views/landing/tests/LandingView.test.tsx` | 26 |
| `src/theme/tests/theme.test.tsx` | 27, motion switch |
| `src/components/api-key-modal/tests/ApiKeyModal.test.tsx` | 28–33 |
| `src/tests/config.test.ts` | Env defaults and explicit values |

## Dependencies
- `@testing-library/react`, `@testing-library/user-event`, `@testing-library/dom`
- `@happy-dom/global-registrator`

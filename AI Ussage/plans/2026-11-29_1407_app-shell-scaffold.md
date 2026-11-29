# Plan: Data Wizard App Shell & Scaffold

- **Created:** 2026-11-29 14:07 PST
- **Status:** IMPLEMENTED (2026-11-29)
- **Source spec:** `data-wizard/app/SPEC.md` (checked against root `SPEC.md`)
- **Root SPEC phase:** "Basic App Setup"

---

## 1. High-Level Change Description

Stand up the `data-wizard/app` frontend: a TypeScript React app run and tested with Bun, routed with React Router, and styled entirely with Ant Design. This plan covers everything in the app SPEC that **does not need a real backend service**:

- Project scaffold (Bun, TS strict, ESLint, test setup, dev script)
- Overall layout: sticky header with tabs, user-settings menu on the right, sticky footer, hamburger menu on mobile
- Emulated sign-in (email only, password ignored)
- Landing page (project description and video placeholder)
- User settings dropdown with dark-mode and dev-mode toggles
- Routing with placeholder pages for the views that later plans will build
- Service clients written as typed interfaces with in-memory mock versions, so the UI works now and switches to the real services later without UI changes

### Out of scope (each gets its own plan once its service exists)

| Feature | Blocked on |
|---|---|
| Connections config view (list, add, edit) | User Service (warehouse connections CRUD) |
| Service Health page polling and toasts | Health endpoints on every service |
| Warehouse Explorer, data sample, "Show original" toggle | Warehouse and Trino services |
| Column data-quality coloring and hover detail | Data Quality service |
| Trino function and view inspectors, export | Trino service |
| Hovering agent chat window | Agent service |

These still get a **route and a placeholder page** in this plan so the navigation is complete.

### Proposed structure

```
data-wizard/app/
├── package.json            # bun scripts: dev, build, test, lint, typecheck
├── tsconfig.json           # strict
├── eslint.config.js
├── bunfig.toml             # test preload (happy-dom + testing-library)
├── .env.example            # APP_PORT, USER_SERVICE_URL, USE_MOCK_SERVICES
├── README.md
├── public/index.html
├── src/
│   ├── main.tsx            # entry: providers + router
│   ├── router.tsx          # route table + auth guard
│   ├── layout/             # AppLayout (header/tabs/footer/hamburger), README.md
│   ├── views/
│   │   ├── sign-in/
│   │   ├── landing/
│   │   ├── explorer/       # placeholder
│   │   ├── status/         # placeholder (service status)
│   │   └── not-found/
│   ├── components/
│   │   └── user-settings-menu/
│   ├── state/              # SessionContext (current user + UI prefs)
│   └── services/
│       └── user/           # UserClient interface, mock client, http client stub
└── test/setup.ts
scripts/dev/frontend/
├── setup.sh                # bun install
└── run.sh                  # bun dev with .env
```

### Routes

| Path | View | Guard |
|---|---|---|
| `/sign-in` | Sign In (full page, no header or footer) | Public; redirects to `/` if already signed in |
| `/` | Landing | Signed in |
| `/explorer` | Warehouse Explorer (placeholder) | Signed in |
| `/status` | Status (placeholder for Service Health) | Signed in **and** dev mode on; otherwise redirect to `/` |
| `*` | Not Found | — |

### Key design decisions (please confirm)

1. **Bun is the dev server, bundler, package manager, and test runner.** No separate build tool. Bun 1.4 serves and bundles React with HMR natively, per the "use native tools" rule. React Router is used in **data mode** (`createBrowserRouter`), which covers everything the spec asks for.
2. **The app is a self-contained package**, not a Bun workspace with shared lint and tsconfig. This is the simplest option and matches the "individually deployable" rule.
3. **Session and preferences live in a React context.** The signed-in user id is kept in `localStorage` so a page refresh does not sign the user out. Dark mode and dev mode are saved through `UserClient` (the mock for now, the User Service later).
4. **Dark mode uses Ant Design's `ConfigProvider` with `theme.darkAlgorithm`.** No custom CSS.
5. **Mobile layout uses Ant Design's `Grid.useBreakpoint()`.** Below `md`, the tabs become a hamburger button that opens a `Drawer` with a `Menu`, and the user settings move into that drawer.
6. **Mock services by default** (`USE_MOCK_SERVICES=true`). The mock user list is seeded with 2–3 users, and the same ids will be used later for the `users` DB seed data.

### Dependencies (all require your approval; to be recorded in `/DEPENDENCIES.md`)

| Package | Purpose | Type |
|---|---|---|
| `react`, `react-dom` | UI | runtime |
| `react-router` | Routing | runtime |
| `antd`, `@ant-design/icons` | UI toolkit and icons | runtime |
| `typescript`, `@types/react`, `@types/react-dom` | Typing | dev |
| `eslint`, `typescript-eslint`, `eslint-plugin-react-hooks` | Linting | dev |
| `@testing-library/react`, `@testing-library/user-event` | Component tests | dev |
| `@happy-dom/global-registrator` | DOM for `bun test` | dev |

All packages are open source. Versions will be pinned to the latest stable release when they are installed.

---

## 2. Change Implementation Checklist

- [x] Get approval for this plan, the dependencies, and the test cases (§4)
- [x] Create `/DEPENDENCIES.md` with the approved entries
- [x] Scaffold `data-wizard/app` (package.json, tsconfig, eslint config, bunfig, `.env.example`, index.html, main.tsx)
- [x] Add `scripts/dev/frontend/setup.sh` and `run.sh`
- [x] Write the test setup (happy-dom preload) and one smoke test **(tests come first from here on)**
- [x] `services/user`: `UserClient` interface, mock client, HTTP client stub, and README
- [x] `state/SessionContext`: sign in, sign out, current user, and preference updates
- [x] `router.tsx`: route table, auth guard, dev-mode guard
- [x] `layout/AppLayout`: sticky header with tabs, settings menu on the right, sticky footer, mobile drawer
- [x] `components/user-settings-menu`: dark-mode and dev-mode switches inline, a "Connections" item (disabled, labeled as coming soon), an "Open API Key" item, and Sign Out
- [x] `components/api-key-modal`: floating form (Ant Design `Modal` + `Form` with a large `Input.TextArea` for pasting a private API key, Save and Cancel), opened from the "Open API Key" item. Save calls `UserClient.saveApiKey`; the mock client keeps the key in memory only (never `localStorage`) until the User Service exists
- [x] `views/sign-in`: full-page form with email and password; looks up the user by email; error when no user matches
- [x] `views/landing`: project description and a video placeholder
- [x] Placeholder views: explorer, status, not-found
- [x] Write a README.md for the layout, each custom component, each view, the user service client, routing, the test suite, and the setup scripts (per documentation rules)
- [x] Run lint, typecheck, and `bun test` and confirm they pass

---

## 3. High-Level Test Change Description

Tests run with `bun test`, `@testing-library/react`, and happy-dom. They are split into:

- **Service client tests:** the mock `UserClient` behaves according to its interface contract.
- **State tests:** `SessionContext` handles sign in and out, saves preferences, and restores the session from storage.
- **Routing tests:** guards redirect correctly. These use a memory router.
- **Component and view tests:** layout, settings menu, sign-in, and landing render and respond to user actions. Responsive behavior is tested by mocking `useBreakpoint`.

We do not test Ant Design internals, only our own wiring.

### Proposed initial test cases (please confirm)

**UserClient (mock)**
1. `findByEmail` returns the matching user. Matching ignores case and surrounding whitespace.
2. `findByEmail` returns `null` for an unknown email.
3. `updatePreferences` saves the dark and dev mode values, and they come back on the next `getUser`.
3a. `saveApiKey` stores the key for that user in memory and reports success.

**SessionContext**
4. Signing in with a known email sets the current user and stores their id.
5. Signing in with an unknown email throws or returns an error, and the session stays empty.
6. Signing out clears the user and the stored id.
7. On mount, a valid stored id restores the session.
8. On mount, a stored id that no longer exists is cleared, and the user ends up signed out.
9. Toggling dark mode or dev mode updates the context and calls `updatePreferences`.

**Router guards**
10. A signed-out user visiting `/` or `/explorer` is redirected to `/sign-in`.
11. A signed-in user visiting `/sign-in` is redirected to `/`.
12. `/status` with dev mode off redirects to `/`. With dev mode on, it renders.
13. An unknown path renders Not Found.

**AppLayout**
14. On desktop, it renders the tabs Home, Explorer, and Status, and the settings menu in the header.
15. The Status tab appears only when dev mode is on.
16. Clicking a tab navigates, and the active tab matches the current route.
17. On mobile, the tabs and settings are hidden, a hamburger button shows, and opening it shows the nav items and settings in a drawer.
18. The footer renders.

**UserSettingsMenu**
19. The dropdown shows the dark-mode switch, the dev-mode switch, Connections, Open API Key, and Sign Out.
20. Flipping a switch calls the context toggle and does not close the dropdown.
21. Sign Out signs the user out and goes to `/sign-in`.

**ApiKeyModal (placeholder)**
28. Clicking "Open API Key" opens the floating form, and the dropdown closes.
29. The form shows a large multi-line text box that accepts a pasted multi-line private key unchanged.
30. Cancel closes the form without calling `saveApiKey`.
31. Save calls `saveApiKey` with the entered text, closes the form, and shows a success message.
32. Save with an empty text box fails validation and makes no client call.
33. If `saveApiKey` rejects, an error message shows and the form stays open with the text intact.

**SignIn view**
22. Submitting a known email with any password navigates to `/`.
23. Submitting an unknown email shows an inline error and stays on the page.
24. An empty or invalid email fails form validation and makes no client call.
25. The page renders without the app header or footer.

**Landing view**
26. Renders the project description and the video placeholder.

**Theme**
27. With dark mode on, `ConfigProvider` receives `darkAlgorithm`. With it off, it receives the default algorithm.

## 4. Test Edge Case Summary

- Email input with mixed case or extra whitespace
- Stale or invalid user id in `localStorage` (user deleted from the seed data)
- `localStorage` unavailable or throwing (private mode): the app still works, but sessions do not survive a refresh
- Dev mode turned **off** while on `/status`: the app redirects away immediately
- Window resized across the `md` breakpoint while the drawer is open: the drawer closes
- A `UserClient` call that rejects (simulating a future network failure): sign-in shows an error instead of crashing

## 5. Test Implementation Checklist

- [x] Write `test/setup.ts` (happy-dom registrator, testing-library cleanup) and preload it in `bunfig.toml`
- [x] Add test helpers: `renderWithProviders` (session, theme, memory router) and a `useBreakpoint` mock
- [x] Write cases 1–3 (UserClient)
- [x] Write cases 4–9 (SessionContext)
- [x] Write cases 10–13 (Router)
- [x] Write cases 14–18 (AppLayout)
- [x] Write cases 19–21 (UserSettingsMenu)
- [x] Write cases 22–25 (SignIn)
- [x] Write cases 26–27 (Landing, Theme)
- [x] Write cases 28–33 (ApiKeyModal)
- [x] Cover the edge cases in §4 in the relevant suites
- [x] Write a test suite README: how to run, layout, and helpers

---

## 6. Spec Review (against `data-wizard/app/SPEC.md` and root `SPEC.md`)

**What this plan covers from the spec:** Setup (all of it), Overall Layout (all of it), Emulated Sign-In (all of it), Landing Page (all of it), and User Settings (the dark and dev toggles, plus the Connections entry point). The Connections editor itself is deferred.

**Resolved in review (2026-11-29):**
- Tabs are **Home, Explorer, Status**.
- All Trino items (inspector view, transform comparison) are out of scope for now.
- OpenAI/OpenRouter key handling is out of scope; a placeholder "Open API Key" settings item opens a floating form.
- Status tab is dev-mode only.
- Open API Key form is a large text box for pasting a private key; Save goes through `UserClient` (mock in memory now, User Service later).
- Test runner is `bun test`.
- Connections menu item is shown disabled with a "coming soon" label.
- Bun is the only dev server and bundler; the app is self-contained.
- User service is faked in memory for now (2–3 seeded users), switchable to the real service via env.
- Dependency list (§1) approved.
- Initial test cases (§3) approved.
- Footer shows project name, version, and repo link.
- Signed-in user id is stored in `localStorage` so a refresh keeps the session.
- SPEC files are maintained by the developer; this plan makes no SPEC edits.
- Plans live in `AI Ussage/plans/`; `.claude/rules/workflow.md` updated to match `settings.json`.


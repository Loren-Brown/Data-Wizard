# app/

Data Wizard frontend: React + TypeScript, react-router for routing, Ant Design for all UI
components. Built with Vite.

## Auth (POC)
Fake login only. `/login` is a prefilled form (`loren.brown@realfakedomain.com` / `password`). Submitting
any values always signs in as Loren Brown: `SessionProvider` stores that email under
`localStorage` key `dw.session.email` and loads the user from `GET /api/user/users/:email`.
Logout clears the key and returns to `/login`. Reloading the page restores the session.

The header's user `Avatar` (`UserOutlined` from `@ant-design/icons`) opens a `Dropdown` with
Dark Mode and Dev Mode `Switch`es plus Logout. Both switches call
`PUT /api/user/users/:email/preferences`. Dark Mode drives the root `ConfigProvider` between
`theme.defaultAlgorithm` and `theme.darkAlgorithm`. Dev Mode shows or hides the Status nav and
route (`/status` redirects home when Dev Mode is off).

## Layout
The app follows antd's **Header-Sider** layout:
- A dark `Layout.Header` holds the title, the horizontal nav `Menu`, and the user avatar.
- Home and Status are full-width content views: a `Card` directly in `Layout.Content`.
- Warehouse Explorer uses the document-style section. A `Breadcrumb` sits above a white panel
  (`Card` containing a nested `Layout`). In the panel, a light `Layout.Sider` lists the
  warehouses as an inline `Menu`, and the content shows the selected warehouse.
- `/login` is a full-screen centered card with no header.

## Ant Design conventions
- `main.tsx` imports `antd/dist/reset.css`. antd 6 has no global reset, and the docs recommend
  importing this one.
- Layout comes from antd components (`Layout`, `Sider`, `Flex`, `Descriptions`, `Form`,
  `Dropdown`, `Avatar`, `Switch`), not CSS.
- Colors and spacing come from the antd theme: `ConfigProvider` (the dark algorithm for the
  header title and for the user's dark-mode preference) and `theme.useToken()`. No hard-coded
  values.
- The app has no CSS files of its own. The remaining inline styles all follow antd's
  Header-Sider example, because antd has no prop for them:
  - `minHeight: "100vh"` on the root `Layout` and the login/loading flex wrappers.
  - The flex row on `Layout.Header`.
  - `flex: 1, minWidth: 0` on the header `Menu`, so items don't collapse into the "..." overflow.
  - Token-based padding on the two `Layout.Content` areas.
- Use the current antd 6 props, e.g. `Alert` `title` instead of the deprecated `message`.

## Scripts
| Command | Purpose |
| --- | --- |
| `bun run dev` | Vite dev server on `APP_PORT` (default `5173`). |
| `bun run build` | Type-check (`tsc`) and produce `dist/`. |
| `bun run test` | Component tests (`bun test`, happy-dom preloaded via `bunfig.toml`). |

## Routes
| Path | View |
| --- | --- |
| `/login` | Fake sign-in form (no header). Redirects to `/` when already logged in. |
| `/` | Home: "Welcome, {firstName} {lastName}". Requires a session. |
| `/warehouse` | Warehouse Explorer: sidebar `Menu` of all warehouses, each with a status dot. Every warehouse's status refreshes every 5s. The selected warehouse shows a `Breadcrumb`, its connection status and type (`Descriptions`), and a `Tree` of schemas and tables when online (an `Alert` when offline). |
| `/status` | Service Status (Dev Mode only): antd `Table` of the five services' health (Healthy, Degraded with dependency errors, or Unreachable), refreshed every 5s. Hidden from the nav and redirected to `/` when Dev Mode is off. |
| `*` | 404 result. |

Unauthenticated visits to any route except `/login` redirect to `/login`.

## Talking to services
The Vite dev server proxies `/api/<service>/*` to each service (prefix stripped), so the app
never makes cross-origin requests:

| Prefix | Target (`.env`) |
| --- | --- |
| `/api/agent` | `VITE_AGENT_URL` (`:4001`) |
| `/api/trino` | `VITE_TRINO_SERVICE_URL` (`:4002`) |
| `/api/user` | `VITE_USER_URL` (`:4003`) |
| `/api/warehouse` | `VITE_WAREHOUSE_URL` (`:4004`) |
| `/api/data-quality` | `VITE_DATA_QUALITY_URL` (`:4005`) |

## Structure
| Path | Purpose |
| --- | --- |
| `src/main.tsx` | Mounts `AppRoutes` inside antd `App`, `BrowserRouter`, and `SessionProvider`. |
| `src/session.tsx` | `SessionProvider` / `useSession`: localStorage session, user load, dark-mode updates. |
| `src/App.tsx` | Route guards, themed `ConfigProvider`, header shell with user menu, and nested routes. |
| `src/api.ts` | Health, warehouse, and user helpers (`fetchUser`, `updatePreferences`). |
| `src/hooks/usePolling.ts` | `usePolling(fn, intervalMs, enabled)`: runs now, then on an interval; restarts when `fn` changes. |
| `src/pages/*` | One component per route. Pages that poll accept `pollIntervalMs` (default 5000) for tests. |
| `test/setup.ts` | Registers happy-dom globals for `bun test`. |
| `test/fetch-mock.ts` | `mockFetch(routes)` (path or `METHOD path`), `userRoutes()`, and canned service responses. |

## Tests
See [plan.md](plan.md).
